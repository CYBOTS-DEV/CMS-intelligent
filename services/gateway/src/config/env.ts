import { z } from "zod";
import { csvSchema, parseEnv, portSchema } from "@cms-intelligent/shared";

const urlSchema = z.url({ protocol: /^https?$/ });

const envSchema = z.object({
    PORT: portSchema.default(4000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    ALLOWED_ORIGINS: csvSchema.default(["http://localhost:5173"]),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
    RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(100000).default(600),
    AUTH_SERVICE_URL: urlSchema.default("http://127.0.0.1:4001"),
    AI_PARSER_SERVICE_URL: urlSchema.default("http://127.0.0.1:4002"),
    CONTENT_SERVICE_URL: urlSchema.default("http://127.0.0.1:4003"),
    // Délai de relais vers l'AiParserService : doit rester supérieur à LLM_TIMEOUT_MS (45 s par défaut).
    AI_PARSER_PROXY_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(180_000).default(60_000),
});

export type GatewayEnv = z.infer<typeof envSchema>;

export const loadEnv = (env: NodeJS.ProcessEnv = process.env): GatewayEnv => parseEnv(envSchema, env);