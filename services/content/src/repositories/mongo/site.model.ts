import mongoose, { Schema, type InferSchemaType } from "mongoose";

const siteSchema = new Schema(
    {
        name: { type: String, required: true, trim: true, maxlength: 120 },
        slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 63 },
        isActive: { type: Boolean, required: true, default: true },
        apiKeyActive: { type: Boolean, required: true, default: false },
        apiKeyId: { type: String, select: false },
        apiKeyHash: { type: String, select: false },
    },
    { timestamps: true, versionKey: false },
);

siteSchema.index({ slug: 1 }, { unique: true });
siteSchema.index({ apiKeyId: 1 }, { unique: true, sparse: true });

export type SiteDocument = InferSchemaType<typeof siteSchema> & { _id: mongoose.Types.ObjectId };

export const SiteModel = mongoose.model("Site", siteSchema);
