import mongoose, { Schema, type InferSchemaType } from "mongoose";

const mediaSchema = new Schema(
    {
        mediaId: { type: String, required: true, match: /^[a-f\d-]{36}$/i },
        siteId: { type: String, required: true, match: /^[a-f\d]{24}$/i },
        mimeType: { type: String, required: true, enum: ["image/png", "image/jpeg", "image/webp"] },
        size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
        createdBy: { type: String, required: true },
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

mediaSchema.index({ siteId: 1, createdAt: -1 });
mediaSchema.index({ mediaId: 1 }, { unique: true });

export type MediaDocument = InferSchemaType<typeof mediaSchema> & { _id: mongoose.Types.ObjectId };

export const MediaModel = mongoose.model("Media", mediaSchema);
