import type { ClientSession } from "mongoose";
import type { Role } from "@cms-intelligent/shared";
import type { AuditEvent, AuditQuery, NewAuditEvent } from "../domain/audit.js";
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
} from "../domain/content.js";

export interface AuditRepository {
    record(event: NewAuditEvent, session?: ClientSession): Promise<AuditEvent>;
    list(query: AuditQuery): Promise<{ events: AuditEvent[]; total: number }>;
}

export interface ContentRepository {
    list(ownerId?: string): Promise<Content[]>;
    findById(id: string, ownerId?: string): Promise<Content | null>;
    listRevisions(contentId: string): Promise<ContentRevision[]>;
    listPublished(siteId: string, type: string | undefined, skip: number, limit: number): Promise<{ contents: PublicContent[]; total: number }>;
    findPublished(siteId: string, id: string): Promise<PublicContent | null>;
    create(input: ContentSnapshot, ownerId: string, actorRole: Role): Promise<Content>;
    update(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        input: ContentSnapshot,
        changedBy: string,
        actorRole: Role,
    ): Promise<ContentUpdateResult>;
    publish(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        publishedAt: Date,
        actorId: string,
        actorRole: Role,
    ): Promise<ContentUpdateResult>;
    unpublish(
        id: string,
        ownerId: string | undefined,
        actorId: string,
        actorRole: Role,
    ): Promise<Content | null>;
    delete(
        id: string,
        ownerId: string | undefined,
        actorId: string,
        actorRole: Role,
    ): Promise<boolean>;
}

export interface SiteRepository {
    list(): Promise<Site[]>;
    findById(id: string): Promise<SiteRecord | null>;
    findBySlug(slug: string): Promise<SiteRecord | null>;
    findByApiKeyId(keyId: string): Promise<SiteRecord | null>;
    create(input: SiteCreateInput, key: SiteKeyMaterial, actorId: string, actorRole: Role): Promise<Site>;
    rotateApiKey(id: string, key: SiteKeyMaterial, actorId: string, actorRole: Role): Promise<Site | null>;
    revokeApiKey(id: string, actorId: string, actorRole: Role): Promise<boolean>;
    setActive(id: string, isActive: boolean, actorId: string, actorRole: Role): Promise<Site | null>;
}
