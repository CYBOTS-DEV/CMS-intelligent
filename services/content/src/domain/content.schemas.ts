import { z } from "zod";

const MAX_SCHEMA_BYTES = 64 * 1024;
const MAX_DATA_BYTES = 64 * 1024;

const titleSchema = z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[^<>]*$/, "Le titre contient des caractères non autorisés.");

const siteNameSchema = z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[^<>]*$/, "Le nom du site contient des caractères non autorisés.");

const siteIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identifiant de site invalide.");
const contentTypeSchema = z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z][a-z0-9-]*$/, "Le type doit être un identifiant simple en minuscules.");

const snapshotShape = {
    title: titleSchema,
    siteName: siteNameSchema.optional(),
    siteId: siteIdSchema.optional(),
    contentType: contentTypeSchema.default("page"),
    jsonSchema: z.record(z.string(), z.unknown()),
    data: z.record(z.string(), z.unknown()),
};

const validateSnapshotSize = (input: { jsonSchema: Record<string, unknown>; data: Record<string, unknown> }, ctx: z.RefinementCtx) => {
    if (Buffer.byteLength(JSON.stringify(input.jsonSchema), "utf8") > MAX_SCHEMA_BYTES) {
        ctx.addIssue({ code: "custom", path: ["jsonSchema"], message: "Le JSON Schema dépasse 64 Kio." });
    }
    if (Buffer.byteLength(JSON.stringify(input.data), "utf8") > MAX_DATA_BYTES) {
        ctx.addIssue({ code: "custom", path: ["data"], message: "Les données dépassent 64 Kio." });
    }
};

export const createContentSchema = z.strictObject(snapshotShape).superRefine(validateSnapshotSize);

export const updateContentSchema = z
    .strictObject({
        ...snapshotShape,
        expectedVersion: z.number().int().min(1),
    })
    .superRefine(validateSnapshotSize);

export const contentIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identifiant de contenu invalide.");
export const publishContentSchema = z.strictObject({
    expectedVersion: z.number().int().min(1),
});
export const publicContentQuerySchema = z.strictObject({
    type: contentTypeSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateContentDto = z.infer<typeof createContentSchema>;
export type UpdateContentDto = z.infer<typeof updateContentSchema>;
