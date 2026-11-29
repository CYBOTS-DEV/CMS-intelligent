import { z } from "zod";
import { parseEnv, portSchema, secretSchema } from "@cms-intelligent/shared";

/** URL d'un fournisseur LLM : HTTPS obligatoire, HTTP toléré uniquement vers la machine locale. */
const llmBaseUrlSchema = z
    .url({ protocol: /^https?$/ })
    .refine((value) => {
        const url = new URL(value);
        return url.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    }, "LLM_BASE_URL doit utiliser HTTPS (HTTP accepté seulement pour localhost).");

/** Une variable laissée vide dans .env (`CLE=`) est traitée comme absente. */
const optional = <T extends z.ZodType>(schema: T) =>
    z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z
    .object({
        PORT: portSchema.default(4002),
        NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
        LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
        // Même secret qu'AuthService : ce service vérifie localement les JWT d'accès.
        JWT_ACCESS_SECRET: secretSchema,
        JWT_ISSUER: z.string().min(1).default("cms-intelligent-auth"),
        JWT_AUDIENCE: z.string().min(1).default("cms-intelligent"),
        TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),

        // Fournisseur LLM : « mock » (hors ligne, sans clé, sans coût) par défaut.
        LLM_PROVIDER: z.enum(["mock", "openai-compatible"]).default("mock"),
        LLM_BASE_URL: optional(llmBaseUrlSchema),
        LLM_API_KEY: optional(z.string().min(1)),
        LLM_MODEL: optional(z.string().max(100)),
        LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(45_000),
        LLM_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(32_000).default(4096),

        // Limites de l'analyse.
        AI_MAX_HTML_CHARS: z.coerce.number().int().min(1000).max(2_000_000).default(500_000),
        AI_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
        AI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
    })
    .superRefine((env, ctx) => {
        if (env.LLM_PROVIDER !== "openai-compatible") return;
        for (const key of ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"] as const) {
            if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} est requis avec LLM_PROVIDER=openai-compatible.` });
        }
    });

export type ServiceEnv = z.infer<typeof envSchema>;

export const loadEnv = (env: NodeJS.ProcessEnv = process.env): ServiceEnv => parseEnv(envSchema, env);
