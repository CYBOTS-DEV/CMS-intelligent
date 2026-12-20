import mongoose, { Schema, type InferSchemaType } from "mongoose";

const publishedSnapshotSchema = new Schema(
    {
        siteId: { type: String, required: true },
        contentType: { type: String, required: true },
        title: { type: String, required: true },
        data: { type: Schema.Types.Mixed, required: true },
        version: { type: Number, required: true, min: 1 },
        publishedAt: { type: Date, required: true },
    },
    { _id: false, versionKey: false, minimize: false },
);

const contentSchema = new Schema(
    {
        title: { type: String, required: true, trim: true, maxlength: 120 },
        siteName: { type: String, trim: true, maxlength: 120 },
        siteId: { type: String, match: /^[a-f\d]{24}$/i },
        contentType: { type: String, required: true, default: "page", maxlength: 64 },
        ownerId: { type: String, required: true },
        jsonSchema: { type: Schema.Types.Mixed, required: true },
        data: { type: Schema.Types.Mixed, required: true },
        version: { type: Number, required: true, min: 1 },
        status: { type: String, enum: ["draft", "published"], required: true, default: "draft" },
        publishedSnapshot: { type: publishedSnapshotSchema },
    },
    { timestamps: true, versionKey: false, minimize: false },
);

contentSchema.index({ ownerId: 1, updatedAt: -1 });
contentSchema.index({ status: 1, "publishedSnapshot.siteId": 1, "publishedSnapshot.contentType": 1, "publishedSnapshot.publishedAt": -1 });

export type ContentDocument = InferSchemaType<typeof contentSchema> & { _id: mongoose.Types.ObjectId };

export const ContentModel = mongoose.model("Content", contentSchema);
