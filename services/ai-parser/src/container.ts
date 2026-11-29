import { AccessTokenService, type Logger } from "@cms-intelligent/shared";
import type { ServiceEnv } from "./config/env.js";
import { HtmlOutlineExtractor } from "./extraction/html-outline.extractor.js";
import { createAnalysisRateLimiter } from "./http/rate-limit.js";
import type { LlmProvider } from "./llm/llm-provider.js";
import { createLlmProvider } from "./llm/llm-provider.factory.js";
import { PromptBuilder } from "./prompt/prompt-builder.js";
import { type AnalysisRepository, InMemoryAnalysisRepository } from "./repositories/analysis.repository.js";
import { SchemaBuilder } from "./schema/schema-builder.js";
import { AnalysisService } from "./services/analysis.service.js";
import { AnalysisResolver } from "./validation/analysis-resolver.js";
import { LlmResponseParser } from "./validation/llm-response.parser.js";
import type { AppDeps } from "./app.js";

export interface ContainerOverrides {
    llm?: LlmProvider;
    repository?: AnalysisRepository;
}

/**
 * Racine de composition (injection de dépendances manuelle, comme AuthService) :
 * seul endroit qui choisit les implémentations concrètes. Les tests remplacent le LLM et le dépôt.
 */
export function createContainer(env: ServiceEnv, logger: Logger, overrides: ContainerOverrides = {}): AppDeps {
    const accessTokens = new AccessTokenService({
        secret: env.JWT_ACCESS_SECRET,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        ttlSeconds: 900,
    });
    const llm = overrides.llm ?? createLlmProvider(env);
    const repository = overrides.repository ?? new InMemoryAnalysisRepository();
    const service = new AnalysisService({
        extractor: new HtmlOutlineExtractor(),
        promptBuilder: new PromptBuilder(),
        llm,
        responseParser: new LlmResponseParser(),
        resolver: new AnalysisResolver(),
        schemaBuilder: new SchemaBuilder(),
        repository,
        logger,
        maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS,
    });
    return {
        accessTokens,
        logger,
        trustProxy: env.TRUST_PROXY,
        maxHtmlChars: env.AI_MAX_HTML_CHARS,
        analyses: {
            service,
            repository,
            providerName: llm.name,
            rateLimiter: createAnalysisRateLimiter({ windowMinutes: env.AI_RATE_LIMIT_WINDOW_MINUTES, max: env.AI_RATE_LIMIT_MAX }),
        },
    };
}
