import { z } from "zod";

const nameSchema = z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[^<>]*$/, "Le nom du site contient des caractères non autorisés.");

const slugSchema = z.string().trim().min(2).max(63).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const siteIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Identifiant de site invalide.");
export const createSiteSchema = z.strictObject({ name: nameSchema, slug: slugSchema });
export const setSiteActiveSchema = z.strictObject({ isActive: z.boolean() });

export type CreateSiteDto = z.infer<typeof createSiteSchema>;
