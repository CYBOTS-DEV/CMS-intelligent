import { isValidObjectId } from "mongoose";
import type { Role } from "@cms-intelligent/shared";
import type { AuditAction } from "../../domain/audit.js";
import type { Site, SiteCreateInput, SiteKeyMaterial, SiteRecord } from "../../domain/content.js";
import type { AuditRepository, SiteRepository } from "../ports.js";
import { MongoAuditRepository } from "./mongo-audit.repository.js";
import { SiteModel, type SiteDocument } from "./site.model.js";

const toSite = (doc: SiteDocument): Site => ({
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    isActive: doc.isActive,
    apiKeyActive: doc.apiKeyActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
});

const toSiteRecord = (doc: SiteDocument): SiteRecord => ({
    ...toSite(doc),
    ...(doc.apiKeyId ? { apiKeyId: doc.apiKeyId } : {}),
    ...(doc.apiKeyHash ? { apiKeyHash: doc.apiKeyHash } : {}),
});

export class MongoSiteRepository implements SiteRepository {
    constructor(private readonly audit: AuditRepository = new MongoAuditRepository()) {}

    async list(): Promise<Site[]> {
        const docs = await SiteModel.find().sort({ name: 1 }).lean<SiteDocument[]>();
        return docs.map(toSite);
    }

    async findById(id: string): Promise<SiteRecord | null> {
        if (!isValidObjectId(id)) return null;
        const doc = await SiteModel.findById(id).select("+apiKeyId +apiKeyHash").lean<SiteDocument>();
        return doc ? toSiteRecord(doc) : null;
    }

    async findBySlug(slug: string): Promise<SiteRecord | null> {
        const doc = await SiteModel.findOne({ slug }).select("+apiKeyId +apiKeyHash").lean<SiteDocument>();
        return doc ? toSiteRecord(doc) : null;
    }

    async findByApiKeyId(keyId: string): Promise<SiteRecord | null> {
        const doc = await SiteModel.findOne({ apiKeyId: keyId }).select("+apiKeyId +apiKeyHash").lean<SiteDocument>();
        return doc ? toSiteRecord(doc) : null;
    }

    async create(input: SiteCreateInput, key: SiteKeyMaterial, actorId: string, actorRole: Role): Promise<Site> {
        let site: Site | undefined;
        await SiteModel.db.transaction(async (session) => {
            const [doc] = await SiteModel.create(
                [{ ...input, apiKeyActive: true, apiKeyId: key.keyId, apiKeyHash: key.keyHash }],
                { session },
            );
            if (!doc) throw new Error("MongoDB did not return the created site.");
            await this.audit.record(this.auditEntry(actorId, actorRole, "site.created", doc._id.toString()), session);
            site = toSite(doc.toObject() as SiteDocument);
        });
        if (!site) throw new Error("Site creation transaction completed without a document.");
        return site;
    }

    async rotateApiKey(id: string, key: SiteKeyMaterial, actorId: string, actorRole: Role): Promise<Site | null> {
        if (!isValidObjectId(id)) return null;
        let site: Site | null = null;
        await SiteModel.db.transaction(async (session) => {
            const doc = await SiteModel.findByIdAndUpdate(
                id,
                { $set: { apiKeyActive: true, apiKeyId: key.keyId, apiKeyHash: key.keyHash } },
                { returnDocument: "after", runValidators: true, session },
            );
            if (!doc) return;
            await this.audit.record(this.auditEntry(actorId, actorRole, "site.key.rotated", id), session);
            site = toSite(doc.toObject() as SiteDocument);
        });
        return site;
    }

    async revokeApiKey(id: string, actorId: string, actorRole: Role): Promise<boolean> {
        if (!isValidObjectId(id)) return false;
        let revoked = false;
        await SiteModel.db.transaction(async (session) => {
            const result = await SiteModel.updateOne(
                { _id: id },
                { $set: { apiKeyActive: false }, $unset: { apiKeyId: 1, apiKeyHash: 1 } },
                { session },
            );
            if (!result.matchedCount) return;
            await this.audit.record(this.auditEntry(actorId, actorRole, "site.key.revoked", id), session);
            revoked = true;
        });
        return revoked;
    }

    async setActive(id: string, isActive: boolean, actorId: string, actorRole: Role): Promise<Site | null> {
        if (!isValidObjectId(id)) return null;
        let site: Site | null = null;
        await SiteModel.db.transaction(async (session) => {
            const doc = await SiteModel.findByIdAndUpdate(
                id,
                { $set: { isActive } },
                { returnDocument: "after", runValidators: true, session },
            );
            if (!doc) return;
            await this.audit.record(this.auditEntry(actorId, actorRole, "site.updated", id), session);
            site = toSite(doc.toObject() as SiteDocument);
        });
        return site;
    }

    private auditEntry(actorId: string, actorRole: Role, action: AuditAction, targetId: string) {
        return { actorId, actorRole, action, targetType: "site" as const, targetId };
    }
}
