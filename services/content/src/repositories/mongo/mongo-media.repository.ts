import type { Media, NewMedia } from "../../domain/media.js";
import type { MediaRepository } from "../../domain/media.js";
import type { AuditRepository } from "../ports.js";
import { MongoAuditRepository } from "./mongo-audit.repository.js";
import { MediaModel, type MediaDocument } from "./media.model.js";

const toMedia = (doc: MediaDocument): Media => ({
    id: doc.mediaId,
    siteId: doc.siteId,
    mimeType: doc.mimeType as Media["mimeType"],
    size: doc.size,
    createdBy: doc.createdBy,
    createdAt: doc.createdAt,
});

export class MongoMediaRepository implements MediaRepository {
    constructor(private readonly audit: AuditRepository = new MongoAuditRepository()) {}

    async create(input: NewMedia): Promise<Media> {
        let media: Media | undefined;
        await MediaModel.db.transaction(async (session) => {
            const [doc] = await MediaModel.create([input], { session });
            if (!doc) throw new Error("MongoDB did not return the media metadata.");
            await this.audit.record(
                {
                    actorId: input.createdBy,
                    actorRole: input.actorRole,
                    action: "media.uploaded",
                    targetType: "media",
                    targetId: input.mediaId,
                },
                session,
            );
            media = toMedia(doc.toObject() as MediaDocument);
        });
        if (!media) throw new Error("Media creation transaction completed without metadata.");
        return media;
    }

    async findByIdForSite(id: string, siteId: string): Promise<Media | null> {
        if (!/^[a-f\d-]{36}$/i.test(id)) return null;
        const doc = await MediaModel.findOne({ mediaId: id, siteId }).lean<MediaDocument>();
        return doc ? toMedia(doc) : null;
    }

    async deleteById(id: string): Promise<void> {
        await MediaModel.deleteOne({ mediaId: id });
    }
}
