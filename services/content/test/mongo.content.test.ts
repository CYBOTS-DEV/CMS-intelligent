import mongoose from "mongoose";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AccessTokenService, silentLogger } from "@cms-intelligent/shared";
import { createApp } from "../src/app.js";
import { MongoContentRepository } from "../src/repositories/mongo/mongo-content.repository.js";
import { MongoSiteRepository } from "../src/repositories/mongo/mongo-site.repository.js";
import { MongoMediaRepository } from "../src/repositories/mongo/mongo-media.repository.js";
import { LocalMediaStorage } from "../src/repositories/local/local-media.storage.js";
import { ContentModel } from "../src/repositories/mongo/content.model.js";
import { ContentRevisionModel } from "../src/repositories/mongo/content-revision.model.js";
import { SiteModel } from "../src/repositories/mongo/site.model.js";
import { MediaModel } from "../src/repositories/mongo/media.model.js";
import { AuditEventModel } from "../src/repositories/mongo/audit-event.model.js";
import { MongoAuditRepository } from "../src/repositories/mongo/mongo-audit.repository.js";
import { AuditService } from "../src/services/audit.service.js";
import type { AuditRepository } from "../src/repositories/ports.js";
import { ContentService } from "../src/services/content.service.js";
import { SiteService } from "../src/services/site.service.js";
import { MediaService } from "../src/services/media.service.js";
import { CONTENT_SNAPSHOT } from "./helpers.js";

describe("MongoContentRepository (intégration replica set)", () => {
    let server: { getUri(dbName?: string): string; stop(): Promise<boolean> } | undefined;
    let mediaDirectory: string;
    const auditRepository = new MongoAuditRepository();
    const repository = new MongoContentRepository(auditRepository);
    const siteRepository = new MongoSiteRepository(auditRepository);
    const sites = new SiteService(siteRepository);
    const mediaRepository = new MongoMediaRepository(auditRepository);
    const accessTokens = new AccessTokenService({
        secret: "content-mongo-test-secret-0123456789",
        issuer: "test",
        audience: "test",
        ttlSeconds: 900,
    });
    let app: Express;

    beforeAll(async () => {
        mediaDirectory = await mkdtemp(path.join(tmpdir(), "cms-content-media-test-"));
        app = createApp({
            accessTokens,
            content: new ContentService(repository, siteRepository),
            sites,
            media: new MediaService(mediaRepository, new LocalMediaStorage(mediaDirectory), siteRepository),
            audit: new AuditService(auditRepository),
            logger: silentLogger,
            trustProxy: 0,
            healthChecks: { mongodb: () => mongoose.connection.readyState === 1 },
        });
        const { MongoMemoryReplSet } = await import("mongodb-memory-server");
        server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
        await mongoose.connect(server.getUri("cms_content_test"));
        await mongoose.syncIndexes();
    }, 120_000);

    beforeEach(async () => {
        await mongoose.connection.db?.dropDatabase();
        await mongoose.syncIndexes();
    });

    afterAll(async () => {
        await mongoose.disconnect();
        await server?.stop();
        await rm(mediaDirectory, { recursive: true, force: true });
    });

    it("persiste, relit, modifie et supprime le contenu avec son historique transactionnel", async () => {
        const created = await repository.create(CONTENT_SNAPSHOT, "editor-1", "editor");
        expect(created).toMatchObject({ title: "Accueil", ownerId: "editor-1", version: 1 });
        expect(await repository.findById(created.id)).toMatchObject({ id: created.id, data: CONTENT_SNAPSHOT.data });
        expect(await ContentRevisionModel.countDocuments({ contentId: created.id })).toBe(1);

        const updated = await repository.update(
            created.id,
            "editor-1",
            1,
            { ...CONTENT_SNAPSHOT, title: "Page mise à jour", data: { hero: { title: "Bonjour", link: "/about" } } },
            "editor-1",
            "editor",
        );
        expect(updated.kind).toBe("updated");
        if (updated.kind !== "updated") throw new Error("Expected content update to succeed.");
        expect(updated.content.version).toBe(2);
        expect(updated.content.siteName).toBe("Site de test");

        const withoutSiteName = await repository.update(
            created.id,
            "editor-1",
            2,
            { title: "Sans nom de site", contentType: "page", jsonSchema: CONTENT_SNAPSHOT.jsonSchema, data: CONTENT_SNAPSHOT.data },
            "editor-1",
            "editor",
        );
        expect(withoutSiteName.kind).toBe("updated");
        if (withoutSiteName.kind !== "updated") throw new Error("Expected content update to succeed.");
        expect(withoutSiteName.content).not.toHaveProperty("siteName");

        const revisions = await repository.listRevisions(created.id);
        expect(revisions.map((revision) => revision.version)).toEqual([3, 2, 1]);
        expect(revisions[0]).not.toHaveProperty("siteName");
        expect(await ContentRevisionModel.countDocuments({ contentId: created.id })).toBe(3);

        expect(await repository.delete(created.id, "someone-else", "someone-else", "editor")).toBe(false);
        expect(await repository.delete(created.id, "editor-1", "editor-1", "editor")).toBe(true);
        expect(await ContentModel.countDocuments({ _id: created.id })).toBe(0);
        expect(await ContentRevisionModel.countDocuments({ contentId: created.id })).toBe(3);
    }, 30_000);

    it("annule création, version et révision si l'écriture d'audit échoue", async () => {
        const failingAudit: AuditRepository = {
            record: async () => {
                throw new Error("Audit unavailable.");
            },
            list: async () => ({ events: [], total: 0 }),
        };
        const repositoryWithFailingAudit = new MongoContentRepository(failingAudit);

        await expect(repositoryWithFailingAudit.create(CONTENT_SNAPSHOT, "editor-1", "editor")).rejects.toThrow(
            "Audit unavailable.",
        );
        expect(await ContentModel.countDocuments()).toBe(0);
        expect(await ContentRevisionModel.countDocuments()).toBe(0);

        const created = await repository.create(CONTENT_SNAPSHOT, "editor-1", "editor");
        await expect(
            repositoryWithFailingAudit.update(
                created.id,
                "editor-1",
                1,
                { ...CONTENT_SNAPSHOT, title: "Ne doit pas être persisté" },
                "editor-1",
                "editor",
            ),
        ).rejects.toThrow("Audit unavailable.");
        expect(await repository.findById(created.id)).toMatchObject({ version: 1, title: CONTENT_SNAPSHOT.title });
        expect(await ContentRevisionModel.countDocuments({ contentId: created.id })).toBe(1);
    }, 30_000);

    it("isole les editors et garantit une seule mise à jour concurrente par version", async () => {
        const created = await repository.create(CONTENT_SNAPSHOT, "editor-1", "editor");
        expect(await repository.findById(created.id, "editor-2")).toBeNull();
        expect(await repository.update(created.id, "editor-2", 1, CONTENT_SNAPSHOT, "editor-2", "editor")).toMatchObject({
            kind: "not_found",
        });

        const updates = await Promise.all([
            repository.update(created.id, "editor-1", 1, { ...CONTENT_SNAPSHOT, title: "Update A" }, "editor-1", "editor"),
            repository.update(created.id, "editor-1", 1, { ...CONTENT_SNAPSHOT, title: "Update B" }, "editor-1", "editor"),
        ]);
        expect(updates.filter((result) => result.kind === "updated")).toHaveLength(1);
        expect(updates.filter((result) => result.kind === "version_conflict")).toHaveLength(1);
        expect(await ContentRevisionModel.countDocuments({ contentId: created.id })).toBe(2);
    }, 30_000);

    it("sert le CRUD via HTTP et confirme la persistance réelle de l'API", async () => {
        const auth = `Bearer ${accessTokens.sign({ id: "editor-http", role: "editor" })}`;
        expect((await request(app).get("/api/content/health")).body.checks.mongodb).toBe("up");

        const response = await request(app).post("/api/content").set("Authorization", auth).send(CONTENT_SNAPSHOT);
        expect(response.status).toBe(201);
        const id = response.body.content.id as string;
        expect(await ContentModel.countDocuments({ _id: id, ownerId: "editor-http" })).toBe(1);

        const fetched = await request(app).get(`/api/content/${id}`).set("Authorization", auth);
        expect(fetched.status).toBe(200);
        expect(fetched.body.content.data).toEqual(CONTENT_SNAPSHOT.data);

        const update = await request(app)
            .put(`/api/content/${id}`)
            .set("Authorization", auth)
            .send({ ...CONTENT_SNAPSHOT, title: "Persisté par HTTP", expectedVersion: 1 });
        expect(update.status).toBe(200);
        expect(update.body.content.version).toBe(2);
        expect(await ContentRevisionModel.countDocuments({ contentId: id })).toBe(2);
        const events = await AuditEventModel.find({ targetId: id }).lean();
        expect(events.map((event) => event.action)).toEqual(["content.created", "content.updated"]);
        expect(events.map((event) => event.actorId)).toEqual(["editor-http", "editor-http"]);
        expect(JSON.stringify(events)).not.toContain("Bienvenue");
    }, 30_000);

    it("persiste les clés hachées et sert uniquement le snapshot publié du site associé", async () => {
        const { site, apiKey } = await sites.create({ name: "Mongo Site", slug: "mongo-site" }, "admin-1", "admin");
        const keyId = apiKey.match(/^cms_live_([a-f\d]{18})\./)?.[1];
        const storedSite = await SiteModel.findById(site.id).select("+apiKeyId +apiKeyHash").lean();
        expect(storedSite?.apiKeyId).toBe(keyId);
        expect(storedSite?.apiKeyHash).toBeTruthy();
        expect(storedSite?.apiKeyHash).not.toBe(apiKey);
        expect((await SiteModel.findById(site.id).lean())?.apiKeyHash).toBeUndefined();
        const siteEvent = await AuditEventModel.findOne({ targetId: site.id }).lean();
        expect(siteEvent).toMatchObject({ actorId: "admin-1", actorRole: "admin", action: "site.created", targetType: "site" });
        expect(JSON.stringify(siteEvent)).not.toContain(apiKey);

        const created = await repository.create({ ...CONTENT_SNAPSHOT, siteId: site.id }, "editor-1", "editor");
        const auth = `Bearer ${accessTokens.sign({ id: "editor-1", role: "editor" })}`;
        const published = await request(app)
            .post(`/api/content/${created.id}/publish`)
            .set("Authorization", auth)
            .send({ expectedVersion: 1 });
        expect(published.status).toBe(200);
        expect(published.body.content.status).toBe("published");
        expect(await ContentModel.findById(created.id).then((document) => document?.status)).toBe("published");

        const updated = await repository.update(
            created.id,
            "editor-1",
            1,
            { ...CONTENT_SNAPSHOT, title: "Nouvelle version en brouillon", siteId: site.id },
            "editor-1",
            "editor",
        );
        expect(updated.kind).toBe("updated");
        const publicRead = await request(app)
            .get(`/api/content/public/v1/contents/${created.id}`)
            .set("X-API-Key", apiKey);
        expect(publicRead.status).toBe(200);
        expect(publicRead.body.content).toMatchObject({ title: "Accueil", version: 1 });

        const republished = await request(app)
            .post(`/api/content/${created.id}/publish`)
            .set("Authorization", auth)
            .send({ expectedVersion: 2 });
        expect(republished.status).toBe(200);
        expect(
            (await request(app).get(`/api/content/public/v1/contents/${created.id}`).set("X-API-Key", apiKey)).body.content,
        ).toMatchObject({ title: "Nouvelle version en brouillon", version: 2 });

        expect((await request(app).delete(`/api/content/${created.id}/publish`).set("Authorization", auth)).status).toBe(200);
        expect(
            (await request(app).get(`/api/content/public/v1/contents/${created.id}`).set("X-API-Key", apiKey)).status,
        ).toBe(404);
    }, 30_000);

    it("persiste les métadonnées média dans Mongo et les octets dans le stockage local", async () => {
        const { site, apiKey } = await sites.create({ name: "Media Site", slug: "media-site" }, "admin-1", "admin");
        const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
        const auth = `Bearer ${accessTokens.sign({ id: "editor-1", role: "editor" })}`;
        const uploaded = await request(app)
            .post(`/api/content/media?siteId=${site.id}`)
            .set("Authorization", auth)
            .set("Content-Type", "image/png")
            .send(bytes);

        expect(uploaded.status).toBe(201);
        expect(await MediaModel.countDocuments({ mediaId: uploaded.body.media.id, siteId: site.id })).toBe(1);
        expect(await AuditEventModel.findOne({ targetId: uploaded.body.media.id }).lean()).toMatchObject({
            actorId: "editor-1",
            actorRole: "editor",
            action: "media.uploaded",
            targetType: "media",
        });
        const fetched = await request(app)
            .get(uploaded.body.url)
            .set("X-API-Key", apiKey);
        expect(fetched.status).toBe(200);
        expect(fetched.headers["content-type"]).toMatch(/^image\/png/);
        expect(fetched.body).toEqual(bytes);
    }, 30_000);
});
