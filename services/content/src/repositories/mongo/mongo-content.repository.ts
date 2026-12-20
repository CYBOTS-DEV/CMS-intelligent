import mongoose, { isValidObjectId } from "mongoose";
import type { Role } from "@cms-intelligent/shared";
import type { AuditAction } from "../../domain/audit.js";
import type { Content, ContentRevision, ContentSnapshot, ContentUpdateResult, PublicContent } from "../../domain/content.js";
import type { AuditRepository, ContentRepository } from "../ports.js";
import { MongoAuditRepository } from "./mongo-audit.repository.js";
import { ContentModel, type ContentDocument } from "./content.model.js";
import { ContentRevisionModel, type ContentRevisionDocument } from "./content-revision.model.js";

const ownerFilter = (ownerId?: string): Record<string, unknown> => (ownerId ? { ownerId } : {});

const toContent = (doc: ContentDocument): Content => ({
    id: doc._id.toString(),
    title: doc.title,
    ...(doc.siteName ? { siteName: doc.siteName } : {}),
    ...(doc.siteId ? { siteId: doc.siteId } : {}),
    contentType: doc.contentType ?? "page",
    ownerId: doc.ownerId,
    jsonSchema: doc.jsonSchema as Record<string, unknown>,
    data: doc.data as Record<string, unknown>,
    version: doc.version,
    status: doc.status === "published" && doc.publishedSnapshot?.version === doc.version ? "published" : "draft",
    ...(doc.publishedSnapshot
        ? {
              publishedSnapshot: {
                  siteId: doc.publishedSnapshot.siteId,
                  contentType: doc.publishedSnapshot.contentType,
                  title: doc.publishedSnapshot.title,
                  data: doc.publishedSnapshot.data as Record<string, unknown>,
                  version: doc.publishedSnapshot.version,
                  publishedAt: doc.publishedSnapshot.publishedAt,
              },
          }
        : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
});

const toRevision = (doc: ContentRevisionDocument): ContentRevision => ({
    id: doc._id.toString(),
    contentId: doc.contentId.toString(),
    version: doc.version,
    title: doc.title,
    ...(doc.siteName ? { siteName: doc.siteName } : {}),
    ...(doc.siteId ? { siteId: doc.siteId } : {}),
    contentType: doc.contentType ?? "page",
    jsonSchema: doc.jsonSchema as Record<string, unknown>,
    data: doc.data as Record<string, unknown>,
    changedBy: doc.changedBy,
    createdAt: doc.createdAt,
});

const toPublicContent = (doc: ContentDocument): PublicContent => {
    const snapshot = doc.publishedSnapshot;
    if (!snapshot) throw new Error("Published content query returned a document without a snapshot.");
    return {
        id: doc._id.toString(),
        type: snapshot.contentType,
        title: snapshot.title,
        data: snapshot.data as Record<string, unknown>,
        version: snapshot.version,
        publishedAt: snapshot.publishedAt,
    };
};

export class MongoContentRepository implements ContentRepository {
    constructor(private readonly audit: AuditRepository = new MongoAuditRepository()) {}

    async list(ownerId?: string): Promise<Content[]> {
        const docs = await ContentModel.find(ownerFilter(ownerId)).sort({ updatedAt: -1 }).lean<ContentDocument[]>();
        return docs.map(toContent);
    }

    async findById(id: string, ownerId?: string): Promise<Content | null> {
        if (!isValidObjectId(id)) return null;
        const doc = await ContentModel.findOne({ _id: id, ...ownerFilter(ownerId) }).lean<ContentDocument>();
        return doc ? toContent(doc) : null;
    }

    async listRevisions(contentId: string): Promise<ContentRevision[]> {
        if (!isValidObjectId(contentId)) return [];
        const docs = await ContentRevisionModel.find({ contentId }).sort({ version: -1 }).lean<ContentRevisionDocument[]>();
        return docs.map(toRevision);
    }

    async listPublished(siteId: string, type: string | undefined, skip: number, limit: number) {
        const filter = {
            "publishedSnapshot.siteId": siteId,
            ...(type ? { "publishedSnapshot.contentType": type } : {}),
        };
        const [docs, total] = await Promise.all([
            ContentModel.find(filter)
                .sort({ "publishedSnapshot.publishedAt": -1, _id: 1 })
                .skip(skip)
                .limit(limit)
                .lean<ContentDocument[]>(),
            ContentModel.countDocuments(filter),
        ]);
        return { contents: docs.map(toPublicContent), total };
    }

    async findPublished(siteId: string, id: string): Promise<PublicContent | null> {
        if (!isValidObjectId(id)) return null;
        const doc = await ContentModel.findOne({ _id: id, "publishedSnapshot.siteId": siteId }).lean<ContentDocument>();
        return doc ? toPublicContent(doc) : null;
    }

    async create(input: ContentSnapshot, ownerId: string, actorRole: Role): Promise<Content> {
        let created: Content | undefined;
        await mongoose.connection.transaction(async (session) => {
            const [doc] = await ContentModel.create([{ ...input, ownerId, version: 1 }], { session });
            if (!doc) throw new Error("MongoDB did not return the created content.");
            await ContentRevisionModel.create(
                [{ ...input, contentId: doc._id, version: 1, changedBy: ownerId }],
                { session },
            );
            await this.audit.record(
                this.auditEntry(ownerId, actorRole, "content.created", "content", doc._id.toString()),
                session,
            );
            created = toContent(doc.toObject() as ContentDocument);
        });
        if (!created) throw new Error("Content creation transaction completed without a document.");
        return created;
    }

    async update(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        input: ContentSnapshot,
        changedBy: string,
        actorRole: Role,
    ): Promise<ContentUpdateResult> {
        if (!isValidObjectId(id)) return { kind: "not_found" };
        let result: ContentUpdateResult = { kind: "not_found" };

        await mongoose.connection.transaction(async (session) => {
            const scope = ownerFilter(ownerId);
            const doc = await ContentModel.findOneAndUpdate(
                { _id: id, ...scope, version: expectedVersion },
                {
                    $set: {
                        title: input.title,
                        ...(input.siteName ? { siteName: input.siteName } : {}),
                        ...(input.siteId ? { siteId: input.siteId } : {}),
                        jsonSchema: input.jsonSchema,
                        data: input.data,
                        contentType: input.contentType,
                        status: "draft",
                    },
                    $unset: {
                        ...(!input.siteName ? { siteName: 1 } : {}),
                        ...(!input.siteId ? { siteId: 1 } : {}),
                    },
                    $inc: { version: 1 },
                },
                { returnDocument: "after", runValidators: true, session },
            );
            if (!doc) {
                const exists = await ContentModel.exists({ _id: id, ...scope }).session(session);
                result = exists ? { kind: "version_conflict" } : { kind: "not_found" };
                return;
            }

            await ContentRevisionModel.create(
                [{ ...input, contentId: doc._id, version: doc.version, changedBy }],
                { session },
            );
            await this.audit.record(
                this.auditEntry(changedBy, actorRole, "content.updated", "content", doc._id.toString()),
                session,
            );
            result = { kind: "updated", content: toContent(doc.toObject() as ContentDocument) };
        });

        return result;
    }

    async publish(
        id: string,
        ownerId: string | undefined,
        expectedVersion: number,
        publishedAt: Date,
        actorId: string,
        actorRole: Role,
    ): Promise<ContentUpdateResult> {
        if (!isValidObjectId(id)) return { kind: "not_found" };
        let result: ContentUpdateResult = { kind: "not_found" };
        await mongoose.connection.transaction(async (session) => {
            const scope = ownerFilter(ownerId);
            const doc = await ContentModel.findOne({ _id: id, ...scope, version: expectedVersion }).session(session);
            if (!doc) {
                const exists = await ContentModel.exists({ _id: id, ...scope }).session(session);
                result = exists ? { kind: "version_conflict" } : { kind: "not_found" };
                return;
            }
            if (!doc.siteId) return;
            doc.status = "published";
            doc.publishedSnapshot = {
                siteId: doc.siteId,
                contentType: doc.contentType,
                title: doc.title,
                data: doc.data,
                version: doc.version,
                publishedAt,
            };
            await doc.save({ session });
            await this.audit.record(
                this.auditEntry(actorId, actorRole, "content.published", "content", doc._id.toString()),
                session,
            );
            result = { kind: "updated", content: toContent(doc.toObject() as ContentDocument) };
        });
        return result;
    }

    async unpublish(
        id: string,
        ownerId: string | undefined,
        actorId: string,
        actorRole: Role,
    ): Promise<Content | null> {
        if (!isValidObjectId(id)) return null;
        let content: Content | null = null;
        await mongoose.connection.transaction(async (session) => {
            const doc = await ContentModel.findOneAndUpdate(
                { _id: id, ...ownerFilter(ownerId) },
                { $set: { status: "draft" }, $unset: { publishedSnapshot: 1 } },
                { returnDocument: "after", runValidators: true, session },
            );
            if (!doc) return;
            await this.audit.record(
                this.auditEntry(actorId, actorRole, "content.unpublished", "content", doc._id.toString()),
                session,
            );
            content = toContent(doc.toObject() as ContentDocument);
        });
        return content;
    }

    async delete(
        id: string,
        ownerId: string | undefined,
        actorId: string,
        actorRole: Role,
    ): Promise<boolean> {
        if (!isValidObjectId(id)) return false;
        let deleted = false;
        await mongoose.connection.transaction(async (session) => {
            const doc = await ContentModel.findOneAndDelete({ _id: id, ...ownerFilter(ownerId) }, { session });
            if (!doc) return;
            await this.audit.record(
                this.auditEntry(actorId, actorRole, "content.deleted", "content", doc._id.toString()),
                session,
            );
            deleted = true;
        });
        return deleted;
    }

    private auditEntry(
        actorId: string,
        actorRole: Role,
        action: AuditAction,
        targetType: "content",
        targetId: string,
    ) {
        return { actorId, actorRole, action, targetType, targetId };
    }
}
