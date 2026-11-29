import { Types } from "mongoose";
import type { NewRefreshToken, RefreshTokenRecord } from "../../domain/user.js";
import type { RefreshTokenRepository } from "../ports.js";
import { RefreshTokenModel, type RefreshTokenDocument } from "./refresh-token.model.js";

const toRecord = (doc: RefreshTokenDocument): RefreshTokenRecord => ({
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    familyId: doc.familyId,
    tokenHash: doc.tokenHash,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt ?? null,
    replacedByHash: doc.replacedByHash ?? null,
    createdAt: doc.createdAt,
    ...(doc.userAgent ? { userAgent: doc.userAgent } : {}),
    ...(doc.ip ? { ip: doc.ip } : {}),
});

export class MongoRefreshTokenRepository implements RefreshTokenRepository {
    async create(token: NewRefreshToken): Promise<RefreshTokenRecord> {
        const doc = await RefreshTokenModel.create({ ...token, userId: new Types.ObjectId(token.userId) });
        return toRecord(doc.toObject() as RefreshTokenDocument);
    }

    async findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
        const doc = await RefreshTokenModel.findOne({ tokenHash: { $eq: tokenHash } }).lean<RefreshTokenDocument>();
        return doc ? toRecord(doc) : null;
    }

    async revokeIfActive(id: string, replacedByHash: string | null): Promise<boolean> {
        const result = await RefreshTokenModel.updateOne(
            { _id: id, revokedAt: null },
            { $set: { revokedAt: new Date(), replacedByHash } },
        );
        return result.modifiedCount === 1;
    }

    async revokeFamily(familyId: string): Promise<void> {
        await RefreshTokenModel.updateMany(
            { familyId: { $eq: familyId }, revokedAt: null },
            { $set: { revokedAt: new Date() } },
        );
    }

    async revokeAllForUser(userId: string): Promise<void> {
        await RefreshTokenModel.updateMany(
            { userId: new Types.ObjectId(userId), revokedAt: null },
            { $set: { revokedAt: new Date() } },
        );
    }
}
