import mongoose from "mongoose";
import { AccessTokenService, silentLogger, type Role } from "@cms-intelligent/shared";
import type { AuditEvent, AuditQuery, NewAuditEvent } from "../src/domain/audit.js";
import { createApp } from "../src/app.js";
import type {
    Content,
    ContentRevision,
    ContentSnapshot,
    ContentUpdateResult,
    PublicContent,
    Site,
    SiteCreateInput,
    SiteKeyMaterial,
    SiteRecord,
} from "../src/domain/content.js";
import type { AllowedImageType, Media, MediaRepository, MediaStorage, NewMedia } from "../src/domain/media.js";
import type { AuditRepository, ContentRepository, SiteRepository } from "../src/repositories/ports.js";
import { AuditService } from "../src/services/audit.service.js";
import { ContentService } from "../src/services/content.service.js";
import { MediaService } from "../src/services/media.service.js";
import { SiteService } from "../src/services/site.service.js";

export const JSON_SCHEMA = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
        hero: {
            type: "object",
            properties: {
                title: { type: "string", minLength: 1, maxLength: 300, "x-cms-field": "text" },
                link: {
                    type: "string",
                    minLength: 1,
                    maxLength: 2048,
                    pattern: "^(?:(?:https?:\\/\\/|mailto:|tel:)[^\\s\\x00-\\x1f\\x7f\\\\]+|#[^\\s\\x00-\\x1f\\x7f\\\\]*|\\/(?![\\/\\\\])[^\\s\\x00-\\x1f\\x7f\\\\]*|(?![A-Za-z][A-Za-z0-9+.\\-]*:)[^\\s\\x00-\\x1f\\x7f\\\\\\/#][^\\s\\x00-\\x1f\\x7f\\\\]*)$",
                    "x-cms-field": "url",
                },
            },
            required: ["title", "link"],
            additionalProperties: false,
            "x-cms-section": "hero",
        },
    },
    required: ["hero"],
    additionalProperties: false,
};

export const CONTENT_SNAPSHOT: ContentSnapshot = {
    title: "Accueil",
    siteName: "Site de test",
    contentType: "page",
    jsonSchema: JSON_SCHEMA,
    data: { hero: { title: "Bienvenue", link: "/contact" } },
};

export class InMemoryContentRepository implements ContentRepository {
    private readonly contents = new Map<string, Content>();
    private readonly revisions = new Map<string, ContentRevision[]>();
    constructor(private readonly audit: AuditRepository = new InMemoryAuditRepository()) {}

    async list(ownerId?: string): Promise<Content[]> {
        return [...this.contents.values()]
            .filter((content) => !ownerId || content.ownerId === ownerId)
            .map((content) => structuredClone(content));
    }

    async findById(id: string, ownerId?: string): Promise<Content | null> {
        const content = this.contents.get(id);
        return content && (!ownerId || content.ownerId === ownerId) ? structuredClone(content) : null;
    }

    async listRevisions(contentId: string): Promise<ContentRevision[]> {
        return structuredClone(this.revisions.get(contentId) ?? []).reverse();
    }

    async listPublished(siteId: string, type: string | undefined, skip: number, limit: number) {
        const published = [...this.contents.values()]
            .filter((content) => content.publishedSnapshot?.siteId === siteId)
            .filter((content) => !type || content.publishedSnapshot?.contentType === type)
            .sort((a, b) => (b.publishedSnapshot?.publishedAt.getTime() ?? 0) - (a.publishedSnapshot?.publishedAt.getTime() ?? 0))
            .map((content) => this.toPublicContent(content));
        return { contents: published.slice(skip, skip + limit), total: published.length };
    }

    async findPublished(siteId: string, id: string): Promise<PublicContent | null> {
        const content = this.contents.get(id);
        return content?.publishedSnapshot?.siteId === siteId ? this.toPublicContent(content) : null;
    }

    async create(input: ContentSnapshot, ownerId: string, actorRole: Role = "editor"): Promise<Content> {
        const now = new Date();
        const content: Content = {
            id: new mongoose.Types.ObjectId().toString(),
            ...structuredClone(input),
            ownerId,
            version: 1,
            status: "draft",
            createdAt: now,
            updatedAt: now,
        };
        this.contents.set(content.id, content);
        this.revisions.set(content.id, [this.revision(content, ownerId)]);
        await this.audit.record({ actorId: ownerId, actorRole, action: "content.created", targetType: "content", targetId: content.id });
        return structuredClone(content);
    }

    async update(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        input: ContentSnapshot,
        changedBy: string,
        actorRole: Role = "editor",
    ): Promise<ContentUpdateResult> {
        const current = this.contents.get(id);
        if (!current || (ownerId && current.ownerId !== ownerId)) return { kind: "not_found" };
        if (current.version !== expectedVersion) return { kind: "version_conflict" };
        const updated: Content = {
            ...structuredClone(input),
            id,
            ownerId: current.ownerId,
            version: current.version + 1,
            status: "draft",
            ...(current.publishedSnapshot ? { publishedSnapshot: structuredClone(current.publishedSnapshot) } : {}),
            createdAt: current.createdAt,
            updatedAt: new Date(),
        };
        this.contents.set(id, updated);
        this.revisions.get(id)?.push(this.revision(updated, changedBy));
        await this.audit.record({ actorId: changedBy, actorRole, action: "content.updated", targetType: "content", targetId: id });
        return { kind: "updated", content: structuredClone(updated) };
    }

    async publish(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        publishedAt: Date,
        actorId = "system",
        actorRole: Role = "admin",
    ): Promise<ContentUpdateResult> {
        const current = this.contents.get(id);
        if (!current || (ownerId && current.ownerId !== ownerId)) return { kind: "not_found" };
        if (current.version !== expectedVersion) return { kind: "version_conflict" };
        if (!current.siteId) return { kind: "not_found" };
        const published: Content = {
            ...current,
            status: "published",
            publishedSnapshot: {
                siteId: current.siteId,
                contentType: current.contentType,
                title: current.title,
                data: structuredClone(current.data),
                version: current.version,
                publishedAt,
            },
        };
        this.contents.set(id, published);
        await this.audit.record({ actorId, actorRole, action: "content.published", targetType: "content", targetId: id });
        return { kind: "updated", content: structuredClone(published) };
    }

    async unpublish(id: string, ownerId?: string, actorId = "system", actorRole: Role = "admin"): Promise<Content | null> {
        const current = this.contents.get(id);
        if (!current || (ownerId && current.ownerId !== ownerId)) return null;
        const { publishedSnapshot: _publishedSnapshot, ...withoutPublished } = current;
        const updated: Content = { ...withoutPublished, status: "draft" };
        this.contents.set(id, updated);
        await this.audit.record({ actorId, actorRole, action: "content.unpublished", targetType: "content", targetId: id });
        return structuredClone(updated);
    }

    async delete(id: string, ownerId?: string, actorId = "system", actorRole: Role = "admin"): Promise<boolean> {
        const current = this.contents.get(id);
        if (!current || (ownerId && current.ownerId !== ownerId)) return false;
        this.contents.delete(id);
        this.revisions.delete(id);
        await this.audit.record({ actorId, actorRole, action: "content.deleted", targetType: "content", targetId: id });
        return true;
    }

    private revision(content: Content, changedBy: string): ContentRevision {
        return {
            id: new mongoose.Types.ObjectId().toString(),
            contentId: content.id,
            version: content.version,
            title: content.title,
            ...(content.siteName ? { siteName: content.siteName } : {}),
            ...(content.siteId ? { siteId: content.siteId } : {}),
            contentType: content.contentType,
            jsonSchema: structuredClone(content.jsonSchema),
            data: structuredClone(content.data),
            changedBy,
            createdAt: content.updatedAt,
        };
    }

    private toPublicContent(content: Content): PublicContent {
        const snapshot = content.publishedSnapshot;
        if (!snapshot) throw new Error("Published content snapshot is missing.");
        return {
            id: content.id,
            type: snapshot.contentType,
            title: snapshot.title,
            data: structuredClone(snapshot.data),
            version: snapshot.version,
            publishedAt: snapshot.publishedAt,
        };
    }
}

export class InMemorySiteRepository implements SiteRepository {
    private readonly sites = new Map<string, SiteRecord>();

    async list(): Promise<Site[]> {
        return [...this.sites.values()].map(({ apiKeyHash: _hash, apiKeyId: _keyId, ...site }) => structuredClone(site));
    }

    async findById(id: string): Promise<SiteRecord | null> {
        const site = this.sites.get(id);
        return site ? structuredClone(site) : null;
    }

    async findBySlug(slug: string): Promise<SiteRecord | null> {
        const site = [...this.sites.values()].find((item) => item.slug === slug);
        return site ? structuredClone(site) : null;
    }

    async findByApiKeyId(keyId: string): Promise<SiteRecord | null> {
        const site = [...this.sites.values()].find((item) => item.apiKeyId === keyId);
        return site ? structuredClone(site) : null;
    }

    async create(input: SiteCreateInput, key: SiteKeyMaterial): Promise<Site> {
        const now = new Date();
        const record: SiteRecord = {
            id: new mongoose.Types.ObjectId().toString(),
            ...input,
            isActive: true,
            apiKeyActive: true,
            apiKeyId: key.keyId,
            apiKeyHash: key.keyHash,
            createdAt: now,
            updatedAt: now,
        };
        this.sites.set(record.id, record);
        const { apiKeyId: _keyId, apiKeyHash: _hash, ...site } = record;
        return structuredClone(site);
    }

    async rotateApiKey(id: string, key: SiteKeyMaterial): Promise<Site | null> {
        const current = this.sites.get(id);
        if (!current) return null;
        const updated = { ...current, apiKeyId: key.keyId, apiKeyHash: key.keyHash, apiKeyActive: true, updatedAt: new Date() };
        this.sites.set(id, updated);
        const { apiKeyId: _keyId, apiKeyHash: _hash, ...site } = updated;
        return structuredClone(site);
    }

    async revokeApiKey(id: string): Promise<boolean> {
        const current = this.sites.get(id);
        if (!current) return false;
        const { apiKeyId: _keyId, apiKeyHash: _hash, ...rest } = current;
        this.sites.set(id, { ...rest, apiKeyActive: false, updatedAt: new Date() });
        return true;
    }

    async setActive(id: string, isActive: boolean): Promise<Site | null> {
        const current = this.sites.get(id);
        if (!current) return null;
        const updated = { ...current, isActive, updatedAt: new Date() };
        this.sites.set(id, updated);
        const { apiKeyId: _keyId, apiKeyHash: _hash, ...site } = updated;
        return structuredClone(site);
    }
}

export class InMemoryMediaRepository implements MediaRepository {
    private readonly media = new Map<string, Media>();

    async create(input: NewMedia): Promise<Media> {
        const media: Media = { ...input, id: input.mediaId, createdAt: new Date() };
        this.media.set(media.id, media);
        return structuredClone(media);
    }

    async findByIdForSite(id: string, siteId: string): Promise<Media | null> {
        const media = this.media.get(id);
        return media?.siteId === siteId ? structuredClone(media) : null;
    }

    async deleteById(id: string): Promise<void> {
        this.media.delete(id);
    }
}

export class InMemoryMediaStorage implements MediaStorage {
    private readonly files = new Map<string, Buffer>();

    async write(id: string, _mimeType: AllowedImageType, bytes: Buffer): Promise<void> {
        this.files.set(id, Buffer.from(bytes));
    }

    async read(id: string, _mimeType: AllowedImageType): Promise<Buffer> {
        const bytes = this.files.get(id);
        if (!bytes) throw new Error("Media file not found.");
        return Buffer.from(bytes);
    }

    async delete(id: string, _mimeType: AllowedImageType): Promise<void> {
        this.files.delete(id);
    }
}

export class InMemoryAuditRepository implements AuditRepository {
    private readonly events: AuditEvent[] = [];

    async record(event: NewAuditEvent): Promise<AuditEvent> {
        const recorded: AuditEvent = {
            ...structuredClone(event),
            id: new mongoose.Types.ObjectId().toString(),
            occurredAt: new Date(),
        };
        this.events.push(recorded);
        return structuredClone(recorded);
    }

    async list(query: AuditQuery): Promise<{ events: AuditEvent[]; total: number }> {
        const matches = this.events
            .filter((event) => !query.actorId || event.actorId === query.actorId)
            .filter((event) => !query.action || event.action === query.action)
            .filter((event) => !query.targetType || event.targetType === query.targetType)
            .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
        return {
            events: structuredClone(matches.slice((query.page - 1) * query.limit, query.page * query.limit)),
            total: matches.length,
        };
    }
}

export const createTestApp = () => {
    const tokens = new AccessTokenService({
        secret: "content-test-secret-0123456789-0123456789",
        issuer: "test",
        audience: "test",
        ttlSeconds: 900,
    });
    const auditRepository = new InMemoryAuditRepository();
    const repository = new InMemoryContentRepository(auditRepository);
    const siteRepository = new InMemorySiteRepository();
    const sites = new SiteService(siteRepository);
    const mediaRepository = new InMemoryMediaRepository();
    const mediaStorage = new InMemoryMediaStorage();
    const media = new MediaService(mediaRepository, mediaStorage, siteRepository);
    const app = createApp({
        accessTokens: tokens,
        content: new ContentService(repository, siteRepository),
        sites,
        media,
        audit: new AuditService(auditRepository),
        logger: silentLogger,
        trustProxy: 0,
    });
    const tokenFor = (id: string, role: "admin" | "editor" | "user") => tokens.sign({ id, role });
    return { app, repository, siteRepository, sites, mediaRepository, mediaStorage, auditRepository, tokenFor };
};
