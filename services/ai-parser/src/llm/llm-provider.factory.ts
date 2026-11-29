import type { ServiceEnv } from "../config/env.js";
import type { LlmProvider } from "./llm-provider.js";
import { MockLlmProvider } from "./mock-llm.provider.js";
import { type FetchFn, OpenAiCompatibleProvider } from "./openai-compatible.provider.js";

type ProviderEnv = Pick<ServiceEnv, "LLM_PROVIDER" | "LLM_BASE_URL" | "LLM_API_KEY" | "LLM_MODEL" | "LLM_TIMEOUT_MS">;

/** Factory : choisit l'implémentation du fournisseur LLM selon la configuration. */
export function createLlmProvider(env: ProviderEnv, fetchFn?: FetchFn): LlmProvider {
    switch (env.LLM_PROVIDER) {
        case "mock":
            return new MockLlmProvider();
        case "openai-compatible": {
            if (!env.LLM_BASE_URL || !env.LLM_API_KEY || !env.LLM_MODEL) {
                throw new Error("LLM_BASE_URL, LLM_API_KEY et LLM_MODEL sont requis pour le fournisseur openai-compatible.");
            }
            return new OpenAiCompatibleProvider(
                { baseUrl: env.LLM_BASE_URL, apiKey: env.LLM_API_KEY, model: env.LLM_MODEL, timeoutMs: env.LLM_TIMEOUT_MS },
                fetchFn,
            );
        }
    }
}
