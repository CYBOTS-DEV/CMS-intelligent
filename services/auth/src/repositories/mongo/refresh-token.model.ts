import mongoose, { Schema, type InferSchemaType } from "mongoose";

const refreshTokenSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        familyId: { type: String, required: true, index: true },
        tokenHash: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true },
        revokedAt: { type: Date, default: null },
        replacedByHash: { type: String, default: null },
        userAgent: { type: String },
        ip: { type: String },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
);

// Purge automatique par MongoDB des jetons expirés (index TTL).
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshTokenDocument = InferSchemaType<typeof refreshTokenSchema> & {
    _id: mongoose.Types.ObjectId;
    createdAt: Date;
};

export const RefreshTokenModel = mongoose.model("RefreshToken", refreshTokenSchema);
