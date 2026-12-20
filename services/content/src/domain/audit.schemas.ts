import { z } from "zod";

const auditActions = [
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
] as const;

export const auditQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    actorId: z.string().trim().min(1).max(120).optional(),
    action: z.enum(auditActions).optional(),
    targetType: z.enum(["content", "site", "media"]).optional(),
}).strict();
