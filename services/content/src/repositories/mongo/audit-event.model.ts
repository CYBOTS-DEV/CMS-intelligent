import mongoose, { Schema, type InferSchemaType } from "mongoose";

const auditEventSchema = new Schema(
    {
        actorId: { type: String, required: true, maxlength: 120 },
        actorRole: { type: String, required: true, enum: ["admin", "editor", "user"] },
        action: {
            type: String,
            required: true,
            enum: [
                "content.created",
                "content.updated",
                "content.deleted",
                "content.published",
                "content.unpublished",
                "site.created",
                "site.key.rotated",
                "site.key.revoked",
                "site.updated",
                "media.uploaded",
            ],
        },
        targetType: { type: String, required: true, enum: ["content", "site", "media"] },
        targetId: { type: String, required: true, maxlength: 120 },
        occurredAt: { type: Date, required: true, default: Date.now },
    },
    { versionKey: false, minimize: false },
);

auditEventSchema.index({ occurredAt: -1, _id: -1 });
auditEventSchema.index({ actorId: 1, occurredAt: -1 });
auditEventSchema.index({ targetType: 1, targetId: 1, occurredAt: -1 });

export type AuditEventDocument = InferSchemaType<typeof auditEventSchema> & { _id: mongoose.Types.ObjectId };

export const AuditEventModel = mongoose.model("AuditEvent", auditEventSchema);
