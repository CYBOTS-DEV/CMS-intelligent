import { z } from "zod";
import { LIMITS } from "../domain/limits.js";
import { AiProviderError, AiTimeoutError } from "../domain/errors.js";
import type { LlmProvider, LlmRequest, LlmResponse } from "./llm-provider.js";

export interface OpenAiCompatibleConfig {
    /** Ex. https://api.fournisseur.example/v1 — l'URL est fixée par la configuration, jamais par l'utilisateur. */
    baseUrl: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
}

export type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

const ChatCompletionSchema = z.object({
    model: z.string().max(200).optional(),
    choices: z
        .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
        .min(1),
});

/**
 * Fournisseur réel compatible avec l'API « Chat Completions » (OpenAI, Azure OpenAI via passerelle,
 * Mistral, serveurs locaux compatibles…). PRÉPARÉ MAIS NON TESTÉ contre un service réel :
 * les tests utilisent un `fetch` simulé injecté.
 *
 * Sécurité : clé uniquement dans l'en-tête Authorization (jamais journalisée) ; redirections refusées
 * (la clé ne peut pas être renvoyée vers un autre hôte) ; délai maximal ; taille de réponse bornée ;
 * le corps des erreurs du fournisseur n'est ni journalisé ni renvoyé au client.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
    readonly name = "openai-compatible";

    constructor(
        private readonly config: OpenAiCompatibleConfig,
        private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
    ) {}

    async complete(request: LlmRequest): Promise<LlmResponse> {
        const timeout = AbortSignal.timeout(this.config.timeoutMs);
        const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
        const url = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

        let response: Response;
        let body: string;
        try {
            response = await this.fetchFn(url, {
                method: "POST",
                redirect: "error",
                signal,
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json",
                    Authorization: `Bearer ${this.config.apiKey}`,
                },
                body: JSON.stringify({
                    model: this.config.model,
                    temperature: 0,
                    max_tokens: request.maxOutputTokens,
                    response_format: { type: "json_object" },
                    messages: [
                        { role: "system", content: request.system },
                        { role: "user", content: request.user },
                    ],
                }),
            });
            body = await readBounded(response, LIMITS.maxLlmResponseChars * 2);
        } catch (error) {
            if (signal.aborted) throw new AiTimeoutError();
            if (error instanceof AiProviderError) throw error;
            throw new AiProviderError("Le fournisseur d'IA est injoignable.");
        }

        if (!response.ok) {
            throw new AiProviderError(`Le fournisseur d'IA a répondu avec le statut ${response.status}.`);
        }
        let json: unknown;
        try {
            json = JSON.parse(body);
        } catch {
            throw new AiProviderError("Réponse du fournisseur d'IA illisible.");
        }
        const parsed = ChatCompletionSchema.safeParse(json);
        const content = parsed.success ? parsed.data.choices[0]?.message.content : null;
        if (!parsed.success || !content) throw new AiProviderError("Réponse du fournisseur d'IA incomplète.");
        return { text: content, model: parsed.data.model ?? this.config.model };
    }
}

/** Lit le corps en s'arrêtant dès que la taille maximale est dépassée. */
async function readBounded(response: Response, maxChars: number): Promise<string> {
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxChars * 4) {
        await response.body?.cancel();
        throw new AiProviderError("Réponse du fournisseur d'IA trop volumineuse.");
    }
    if (!response.body) return "";
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return text;
        text += value;
        if (text.length > maxChars) {
            await reader.cancel();
            throw new AiProviderError("Réponse du fournisseur d'IA trop volumineuse.");
        }
    }
}
