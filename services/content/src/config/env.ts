import { z } from "zod";
import { parseEnv, portSchema, secretSchema } from "@cms-intelligent/shared";

const envSchema = z.object({
    PORT: portSchema.default(4003),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "doit être une URI MongoDB"),
    MEDIA_STORAGE_DIR: z.string().min(1).default(".data/media"),
    // Même secret qu'AuthService : ce service vérifie localement les JWT d'accès.
    JWT_ACCESS_SECRET: secretSchema,
    JWT_ISSUER: z.string().min(1).default("cms-intelligent-auth"),
    JWT_AUDIENCE: z.string().min(1).default("cms-intelligent"),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
});

export type ServiceEnv = z.infer<typeof envSchema>;

export const loadEnv = (env: NodeJS.ProcessEnv = process.env): ServiceEnv => parseEnv(envSchema, env);