import { z } from "zod";
import { booleanSchema, csvSchema, parseEnv, portSchema, secretSchema } from "@cms-intelligent/shared";

const envSchema = z
    .object({
        PORT: portSchema.default(4001),
        NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
        LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
        MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, "doit être une URI MongoDB"),
        JWT_ACCESS_SECRET: secretSchema,
        CSRF_SECRET: secretSchema,
        JWT_ISSUER: z.string().min(1).default("cms-intelligent-auth"),
        JWT_AUDIENCE: z.string().min(1).default("cms-intelligent"),
        ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
        REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
        ALLOWED_ORIGINS: csvSchema.default(["http://localhost:5173"]),
        TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
        PUBLIC_REGISTRATION: booleanSchema.default(false),
    })
    .refine((env) => env.JWT_ACCESS_SECRET !== env.CSRF_SECRET, {
        message: "JWT_ACCESS_SECRET et CSRF_SECRET doivent être différents",
        path: ["CSRF_SECRET"],
    });

export type AuthEnv = z.infer<typeof envSchema>;

export const loadEnv = (env: NodeJS.ProcessEnv = process.env): AuthEnv => parseEnv(envSchema, env);
