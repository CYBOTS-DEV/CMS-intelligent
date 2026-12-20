import mongoose, { Schema, type InferSchemaType } from "mongoose";

const contentRevisionSchema = new Schema(
    {
        contentId: { type: Schema.Types.ObjectId, ref: "Content", required: true },
        version: { type: Number, required: true, min: 1 },
        title: { type: String, required: true, trim: true, maxlength: 120 },
        siteName: { type: String, trim: true, maxlength: 120 },
        siteId: { type: String, match: /^[a-f\d]{24}$/i },
        contentType: { type: String, required: true, default: "page", maxlength: 64 },
        jsonSchema: { type: Schema.Types.Mixed, required: true },
        data: { type: Schema.Types.Mixed, required: true },
        changedBy: { type: String, required: true },
        createdAt: { type: Date, required: true, default: Date.now },
    },
    { versionKey: false, minimize: false },
);

contentRevisionSchema.index({ contentId: 1, version: 1 }, { unique: true });

export type ContentRevisionDocument = InferSchemaType<typeof contentRevisionSchema> & {
    _id: mongoose.Types.ObjectId;
    contentId: mongoose.Types.ObjectId;
};

export const ContentRevisionModel = mongoose.model("ContentRevision", contentRevisionSchema);
