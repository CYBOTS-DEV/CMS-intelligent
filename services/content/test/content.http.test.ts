import request from "supertest";
import { describe, expect, it } from "vitest";
import { CONTENT_SNAPSHOT, createTestApp } from "./helpers.js";

const bearer = (token: string) => `Bearer ${token}`;

describe("ContentService HTTP", () => {
    it("réserve la consultation du journal aux administrateurs et pagine les événements", async () => {
        const { app, tokenFor, auditRepository } = createTestApp();
        await Promise.all(
            ["content.created", "content.updated", "content.deleted"].map((action) =>
                auditRepository.record({
                    actorId: "editor-1",
                    actorRole: "editor",
                    action: action as "content.created" | "content.updated" | "content.deleted",
                    targetType: "content",
                    targetId: `content-${action}`,
                }),
            ),
        );

        expect((await request(app).get("/api/content/audit")).status).toBe(401);
        expect(
            (await request(app).get("/api/content/audit").set("Authorization", bearer(tokenFor("user-1", "user")))).status,
        ).toBe(403);

        const response = await request(app)
            .get("/api/content/audit?page=1&limit=2")
            .set("Authorization", bearer(tokenFor("admin-1", "admin")));
        expect(response.status).toBe(200);
        expect(response.body.events).toHaveLength(2);
        expect(response.body.pagination).toMatchObject({ page: 1, limit: 2, total: 3, pages: 2 });
        expect(response.body.events[0]).toMatchObject({
            actorId: "editor-1",
            actorRole: "editor",
            targetType: "content",
        });
        expect((await request(app)
            .get("/api/content/audit?page=0")
            .set("Authorization", bearer(tokenFor("admin-1", "admin")))).status).toBe(400);
    });

    it("refuse les requêtes sans JWT et réserve le CRUD aux rôles admin/editor", async () => {
        const { app, tokenFor } = createTestApp();
        expect((await request(app).get("/api/content")).status).toBe(401);
        const user = await request(app)
            .get("/api/content")
            .set("Authorization", bearer(tokenFor("user-1", "user")));
        expect(user.status).toBe(403);
    });

    it("crée, lit, versionne, liste et supprime un contenu", async () => {
        const { app, tokenFor } = createTestApp();
        const editorToken = tokenFor("editor-1", "editor");
        const created = await request(app)
            .post("/api/content")
            .set("Authorization", bearer(editorToken))
            .send(CONTENT_SNAPSHOT);

        expect(created.status).toBe(201);
        expect(created.body.content).toMatchObject({
            title: "Accueil",
            ownerId: "editor-1",
            version: 1,
            data: CONTENT_SNAPSHOT.data,
        });

        const id = created.body.content.id as string;
        const updated = await request(app)
            .put(`/api/content/${id}`)
            .set("Authorization", bearer(editorToken))
            .send({
                ...CONTENT_SNAPSHOT,
                data: { hero: { title: "Bienvenue à nouveau", link: "/contact" } },
                expectedVersion: 1,
            });
        expect(updated.status).toBe(200);
        expect(updated.body.content.version).toBe(2);

        const revisions = await request(app)
            .get(`/api/content/${id}/versions`)
            .set("Authorization", bearer(editorToken));
        expect(revisions.status).toBe(200);
        expect(revisions.body.revisions.map((revision: { version: number }) => revision.version)).toEqual([2, 1]);
        expect(revisions.body.revisions[1].data).toEqual(CONTENT_SNAPSHOT.data);

        const read = await request(app).get(`/api/content/${id}`).set("Authorization", bearer(editorToken));
        expect(read.status).toBe(200);
        expect(read.body.content.version).toBe(2);

        const deleted = await request(app).delete(`/api/content/${id}`).set("Authorization", bearer(editorToken));
        expect(deleted.status).toBe(204);
        expect((await request(app).get(`/api/content/${id}`).set("Authorization", bearer(editorToken))).status).toBe(404);
    });

    it("limite les editors à leurs contenus et autorise l'admin à les gérer globalement", async () => {
        const { app, tokenFor } = createTestApp();
        const editorToken = tokenFor("editor-1", "editor");
        const secondEditorToken = tokenFor("editor-2", "editor");
        const created = await request(app)
            .post("/api/content")
            .set("Authorization", bearer(editorToken))
            .send(CONTENT_SNAPSHOT);
        const id = created.body.content.id as string;

        expect((await request(app).get("/api/content").set("Authorization", bearer(secondEditorToken))).body.contents).toEqual([]);
        expect((await request(app).get(`/api/content/${id}`).set("Authorization", bearer(secondEditorToken))).status).toBe(404);
        expect((await request(app).get(`/api/content/${id}`).set("Authorization", bearer(tokenFor("admin-1", "admin")))).status).toBe(200);
    });

    it("rejette les données non conformes au schéma et les références/motifs externes", async () => {
        const { app, tokenFor } = createTestApp();
        const auth = bearer(tokenFor("editor-1", "editor"));
        const invalidData = await request(app)
            .post("/api/content")
            .set("Authorization", auth)
            .send({ ...CONTENT_SNAPSHOT, data: { hero: { title: "", link: "javascript:alert(1)" } } });
        expect(invalidData.status).toBe(400);

        const unsafeSchema = {
            $schema: CONTENT_SNAPSHOT.jsonSchema.$schema,
            $ref: "https://attacker.example/schema.json",
        };
        const invalidSchema = await request(app)
            .post("/api/content")
            .set("Authorization", auth)
            .send({ ...CONTENT_SNAPSHOT, jsonSchema: unsafeSchema });
        expect(invalidSchema.status).toBe(400);

        let nestedSchema: Record<string, unknown> = { type: "string" };
        let nestedData: unknown = "value";
        for (let depth = 0; depth < 40; depth++) {
            nestedSchema = { type: "object", properties: { nested: nestedSchema }, required: ["nested"], additionalProperties: false };
            nestedData = { nested: nestedData };
        }
        const tooDeep = await request(app)
            .post("/api/content")
            .set("Authorization", auth)
            .send({
                ...CONTENT_SNAPSHOT,
                jsonSchema: { $schema: CONTENT_SNAPSHOT.jsonSchema.$schema, ...nestedSchema },
                data: nestedData,
            });
        expect(tooDeep.status).toBe(400);
    });

    it("préserve le texte hostile comme donnée JSON sans le transformer", async () => {
        const { app, tokenFor } = createTestApp();
        const hostileText = '<img src=x onerror="alert(1)">';
        const created = await request(app)
            .post("/api/content")
            .set("Authorization", bearer(tokenFor("editor-1", "editor")))
            .send({
                ...CONTENT_SNAPSHOT,
                data: { hero: { title: hostileText, link: "/contact" } },
            });

        expect(created.status).toBe(201);
        expect(created.body.content.data.hero.title).toBe(hostileText);
    });

    it("rejette les versions obsolètes et les corps avec des champs inconnus", async () => {
        const { app, tokenFor } = createTestApp();
        const auth = bearer(tokenFor("editor-1", "editor"));
        const created = await request(app).post("/api/content").set("Authorization", auth).send(CONTENT_SNAPSHOT);
        const id = created.body.content.id as string;

        const stale = await request(app)
            .put(`/api/content/${id}`)
            .set("Authorization", auth)
            .send({ ...CONTENT_SNAPSHOT, expectedVersion: 2 });
        expect(stale.status).toBe(409);
        expect(stale.body.error.code).toBe("CONTENT_VERSION_CONFLICT");

        const extra = await request(app)
            .post("/api/content")
            .set("Authorization", auth)
            .send({ ...CONTENT_SNAPSHOT, ownerId: "attacker" });
        expect(extra.status).toBe(400);
    });

    it("publie une version explicite et ne restitue jamais un brouillon", async () => {
        const { app, tokenFor } = createTestApp();
        const admin = bearer(tokenFor("admin-1", "admin"));
        const editor = bearer(tokenFor("editor-1", "editor"));
        const createdSite = await request(app)
            .post("/api/content/sites")
            .set("Authorization", admin)
            .send({ name: "Site Alpha", slug: "site-alpha" });
        expect(createdSite.status).toBe(201);
        expect(createdSite.body.site.apiKeyActive).toBe(true);
        expect(createdSite.body.apiKey).toMatch(/^cms_live_[a-f\d]{18}\.[A-Za-z0-9_-]{43}$/);
        expect(JSON.stringify(createdSite.body.site)).not.toContain(createdSite.body.apiKey);

        const siteId = createdSite.body.site.id as string;
        const apiKey = createdSite.body.apiKey as string;
        const created = await request(app)
            .post("/api/content")
            .set("Authorization", editor)
            .send({ ...CONTENT_SNAPSHOT, siteId });
        expect(created.status).toBe(201);
        const contentId = created.body.content.id as string;

        expect((await request(app).get("/api/content/public/v1/contents").set("X-API-Key", apiKey)).status).toBe(200);
        expect(
            (await request(app)
                .get(`/api/content/public/v1/contents/${contentId}`)
                .set("X-API-Key", apiKey)).status,
        ).toBe(404);

        const published = await request(app)
            .post(`/api/content/${contentId}/publish`)
            .set("Authorization", editor)
            .send({ expectedVersion: 1 });
        expect(published.status).toBe(200);
        expect(published.body.content.status).toBe("published");

        const response = await request(app)
            .get(`/api/content/public/v1/contents/${contentId}`)
            .set("X-API-Key", apiKey);
        expect(response.status).toBe(200);
        expect(response.body.content).toMatchObject({
            id: contentId,
            type: "page",
            title: CONTENT_SNAPSHOT.title,
            data: CONTENT_SNAPSHOT.data,
            version: 1,
        });
        expect(response.body.content).not.toHaveProperty("ownerId");
        expect(response.body.content).not.toHaveProperty("jsonSchema");
    });

    it("isole les sites, refuse une clé invalide et conserve le snapshot publié pendant une édition", async () => {
        const { app, tokenFor, repository } = createTestApp();
        const admin = bearer(tokenFor("admin-1", "admin"));
        const editor = bearer(tokenFor("editor-1", "editor"));
        const siteA = (await request(app).post("/api/content/sites").set("Authorization", admin).send({ name: "Alpha", slug: "alpha" })).body;
        const siteB = (await request(app).post("/api/content/sites").set("Authorization", admin).send({ name: "Beta", slug: "beta" })).body;
        const created = await request(app)
            .post("/api/content")
            .set("Authorization", editor)
            .send({ ...CONTENT_SNAPSHOT, siteId: siteA.site.id });
        const id = created.body.content.id as string;
        await request(app).post(`/api/content/${id}/publish`).set("Authorization", editor).send({ expectedVersion: 1 });

        expect(
            (await request(app).get(`/api/content/public/v1/contents/${id}`).set("X-API-Key", siteB.apiKey)).status,
        ).toBe(404);
        expect((await request(app).get("/api/content/public/v1/contents").set("X-API-Key", "not-a-key")).status).toBe(401);

        const updated = await repository.update(
            id,
            "editor-1",
            1,
            { ...CONTENT_SNAPSHOT, title: "Brouillon plus récent", siteId: siteA.site.id },
            "editor-1",
            "editor",
        );
        expect(updated.kind).toBe("updated");
        const stillPublished = await request(app)
            .get(`/api/content/public/v1/contents/${id}`)
            .set("X-API-Key", siteA.apiKey);
        expect(stillPublished.body.content.title).toBe(CONTENT_SNAPSHOT.title);
        expect(stillPublished.body.content.version).toBe(1);
    });

    it("filtre les contenus par type et applique une pagination bornée", async () => {
        const { app, tokenFor } = createTestApp();
        const admin = bearer(tokenFor("admin-1", "admin"));
        const editor = bearer(tokenFor("editor-1", "editor"));
        const site = (await request(app).post("/api/content/sites").set("Authorization", admin).send({ name: "Alpha", slug: "alpha" })).body;
        const ids: string[] = [];

        for (const [title, type] of [["Page A", "page"], ["Article A", "article"], ["Page B", "page"]] as const) {
            const created = await request(app)
                .post("/api/content")
                .set("Authorization", editor)
                .send({ ...CONTENT_SNAPSHOT, title, contentType: type, siteId: site.site.id });
            const id = created.body.content.id as string;
            ids.push(id);
            await request(app).post(`/api/content/${id}/publish`).set("Authorization", editor).send({ expectedVersion: 1 });
        }

        const firstPage = await request(app)
            .get("/api/content/public/v1/contents?type=page&page=1&limit=1")
            .set("X-API-Key", site.apiKey);
        const secondPage = await request(app)
            .get("/api/content/public/v1/contents?type=page&page=2&limit=1")
            .set("X-API-Key", site.apiKey);
        expect(firstPage.body.contents).toHaveLength(1);
        expect(secondPage.body.contents).toHaveLength(1);
        expect(firstPage.body.contents[0].id).not.toBe(secondPage.body.contents[0].id);
        expect(firstPage.body.pagination).toMatchObject({ page: 1, limit: 1, total: 2, pages: 2 });
        expect(
            (await request(app).get("/api/content/public/v1/contents?type=article").set("X-API-Key", site.apiKey).then((res) => res.body.contents)),
        ).toHaveLength(1);
        expect(ids).toHaveLength(3);
    });

    it("révoque et fait tourner les clés uniquement pour les administrateurs", async () => {
        const { app, tokenFor, sites, siteRepository } = createTestApp();
        const admin = bearer(tokenFor("admin-1", "admin"));
        const user = bearer(tokenFor("user-1", "user"));
        const created = await request(app)
            .post("/api/content/sites")
            .set("Authorization", admin)
            .send({ name: "Alpha", slug: "alpha" });
        const id = created.body.site.id as string;
        const oldKey = created.body.apiKey as string;
        const oldKeyId = oldKey.match(/^cms_live_([a-f\d]{18})\./)?.[1];
        const record = oldKeyId ? await siteRepository.findByApiKeyId(oldKeyId) : null;
        expect(record?.apiKeyHash).toBeTruthy();
        expect(record?.apiKeyHash).not.toBe(oldKey);

        expect(
            (await request(app).post(`/api/content/sites/${id}/key`).set("Authorization", user)).status,
        ).toBe(403);
        const rotated = await request(app).post(`/api/content/sites/${id}/key`).set("Authorization", admin);
        expect(rotated.status).toBe(200);
        expect(await sites.authenticate(oldKey).then(() => true, () => false)).toBe(false);
        expect(await sites.authenticate(rotated.body.apiKey).then((site) => site.id)).toBe(id);

        expect((await request(app).delete(`/api/content/sites/${id}/key`).set("Authorization", admin)).status).toBe(204);
        expect(
            (await request(app).get("/api/content/public/v1/contents").set("X-API-Key", rotated.body.apiKey)).status,
        ).toBe(401);
    });

    it("valide les signatures d’image, limite la taille et sert le fichier uniquement au site associé", async () => {
        const { app, tokenFor } = createTestApp();
        const admin = bearer(tokenFor("admin-1", "admin"));
        const editor = bearer(tokenFor("editor-1", "editor"));
        const siteA = (await request(app).post("/api/content/sites").set("Authorization", admin).send({ name: "Alpha", slug: "alpha" })).body;
        const siteB = (await request(app).post("/api/content/sites").set("Authorization", admin).send({ name: "Beta", slug: "beta" })).body;
        const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

        const rejected = await request(app)
            .post(`/api/content/media?siteId=${siteA.site.id}`)
            .set("Authorization", editor)
            .set("Content-Type", "image/png")
            .send(Buffer.from("not an image"));
        expect(rejected.status).toBe(400);

        const uploaded = await request(app)
            .post(`/api/content/media?siteId=${siteA.site.id}`)
            .set("Authorization", editor)
            .set("Content-Type", "image/png")
            .send(png);
        expect(uploaded.status).toBe(201);
        expect(uploaded.body.url).toBe(`/api/content/public/v1/media/${uploaded.body.media.id}`);
        expect(uploaded.body.media.siteId).toBe(siteA.site.id);

        const served = await request(app)
            .get(uploaded.body.url)
            .set("X-API-Key", siteA.apiKey);
        expect(served.status).toBe(200);
        expect(served.headers["content-type"]).toMatch(/^image\/png/);
        expect(served.headers["x-content-type-options"]).toBe("nosniff");
        expect(served.body).toEqual(png);
        expect(
            (await request(app).get(uploaded.body.url).set("X-API-Key", siteB.apiKey)).status,
        ).toBe(404);

        const svg = await request(app)
            .post(`/api/content/media?siteId=${siteA.site.id}`)
            .set("Authorization", editor)
            .set("Content-Type", "image/svg+xml")
            .send("<svg xmlns='http://www.w3.org/2000/svg'/>");
        expect(svg.status).toBe(400);

        const oversized = await request(app)
            .post(`/api/content/media?siteId=${siteA.site.id}`)
            .set("Authorization", editor)
            .set("Content-Type", "image/png")
            .send(Buffer.alloc(5 * 1024 * 1024 + 1, 0));
        expect(oversized.status).toBe(413);
    }, 30_000);
});
