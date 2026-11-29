import { z } from "zod";

/** Secret obligatoire, sans valeur par défaut, d'au moins 32 caractères. */
export const secretSchema = z
    .string()
    .min(32, "doit contenir au moins 32 caractères")
    .refine((value) => !/remplacer|changeme|example/i.test(value), "valeur d'exemple non remplacée");

export const portSchema = z.coerce.number().int().min(1).max(65535);

/** Liste séparée par des virgules (ex. CORS_ORIGINS). */
export const csvSchema = z
    .string()
    .transform((value) => value.split(",").map((v) => v.trim()).filter(Boolean));

export const booleanSchema = z
    .enum(["true", "false", "1", "0"])
    .transform((value) => value === "true" || value === "1");

/**
 * Valide les variables d'environnement au démarrage (« fail fast »).
 * Le message d'erreur cite uniquement les NOMS des variables, jamais leurs valeurs.
 */
export function parseEnv<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv = process.env): z.infer<T> {
    const result = schema.safeParse(env);
    if (!result.success) {
        const problems = result.error.issues
            .map((issue) => `  - ${issue.path.join(".") || "(racine)"} : ${issue.message}`)
            .join("\n");
        throw new Error(`Configuration invalide. Vérifiez votre fichier .env :\n${problems}`);
    }
    return result.data;
}
