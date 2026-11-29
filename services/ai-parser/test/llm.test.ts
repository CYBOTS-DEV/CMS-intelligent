import { describe, expect, it, vi } from "vitest";
import { loadEnv } from "../src/config/env.js";
import { AiProviderError, AiTimeoutError } from "../src/domain/errors.js";
import { createLlmProvider } from "../src/llm/llm-provider.factory.js";
import { MockLlmProvider } from "../src/llm/mock-llm.provider.js";
import { type FetchFn, OpenAiCompatibleProvider } from "../src/llm/openai-compatible.provider.js";

const FAKE_KEY = "fake-test-key-not-a-real-secret";
const config = { baseUrl: "https://llm.example.test/v1/", apiKey: FAKE_KEY, model: "modele-fictif", timeoutMs: 1000 };
const request = { system: "consignes", user: "page", maxOutputTokens: 512 };
const completion = (content: string | null, init: ResponseInit = {}) =>
    new Response(JSON.stringify({ model: "modele-fictif-2026", choices: [{ message: { content } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
        ...init,
    });

describe("OpenAiCompatibleProvider (fetch simulé : AUCUN appel réseau réel)", () => {
    it("envoie une requête Chat Completions conforme et renvoie le contenu", async () => {
        const fetchFn = vi.fn<FetchFn>(async () => completion('{"sections":[]}'));
        const result = await new OpenAiCompatibleProvider(config, fetchFn).complete(request);

        expect(result).toEqual({ text: '{"sections":[]}', model: "modele-fictif-2026" });
        const [url, init] = fetchFn.mock.calls[0]!;
        expect(url).toBe("https://llm.example.test/v1/chat/completions");
        expect(init.method).toBe("POST");
        expect(init.redirect).toBe("error");
        expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${FAKE_KEY}`);
        const body = JSON.parse(init.body as string);
        expect(body).toMatchObject({ model: "modele-fictif", temperature: 0, max_tokens: 512, response_format: { type: "json_object" } });
        expect(body.messages).toEqual([
            { role: "system", content: "consignes" },
            { role: "user", content: "page" },
        ]);
    });

    it("convertit une erreur HTTP en 502 sans divulguer le corps ni la clé", async () => {
        const fetchFn: FetchFn = async () => new Response(`{"error":"invalid key ${FAKE_KEY}"}`, { status: 401 });
        const error = await new OpenAiCompatibleProvider(config, fetchFn).complete(request).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(AiProviderError);
        expect((error as AiProviderError).status).toBe(502);
        expect(JSON.stringify({ message: (error as Error).message, details: (error as AiProviderError).details })).not.toContain(FAKE_KEY);
    });

    it("convertit un dépassement de délai en 504", async () => {
        const fetchFn: FetchFn = (_url, init) =>
            new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
        const provider = new OpenAiCompatibleProvider({ ...config, timeoutMs: 50 }, fetchFn);
        await expect(provider.complete(request)).rejects.toBeInstanceOf(AiTimeoutError);
    });

    it("refuse les redirections (erreur réseau) avec un 502", async () => {
        const fetchFn: FetchFn = async () => {
            throw new TypeError("fetch failed: unexpected redirect");
        };
        await expect(new OpenAiCompatibleProvider(config, fetchFn).complete(request)).rejects.toBeInstanceOf(AiProviderError);
    });

    it.each([
        ["réponse trop volumineuse", () => completion("x".repeat(500_000))],
        ["Content-Length excessif", () => new Response("{}", { headers: { "content-length": String(10_000_000) } })],
        ["corps non JSON", () => new Response("<html>erreur</html>")],
        ["réponse sans contenu", () => completion(null)],
        ["format inattendu", () => new Response(JSON.stringify({ choices: [] }))],
    ])("rejette : %s", async (_label, make) => {
        await expect(new OpenAiCompatibleProvider(config, async () => make()).complete(request)).rejects.toBeInstanceOf(AiProviderError);
    });
});

describe("Factory et configuration du fournisseur", () => {
    const base = { JWT_ACCESS_SECRET: "test-secret-0123456789-0123456789-0123456789" };

    it("utilise le fournisseur simulé par défaut, sans clé", () => {
        const env = loadEnv(base);
        expect(env.LLM_PROVIDER).toBe("mock");
        expect(createLlmProvider(env)).toBeInstanceOf(MockLlmProvider);
    });

    it("traite les variables vides comme absentes", () => {
        expect(loadEnv({ ...base, LLM_API_KEY: "", LLM_BASE_URL: "" }).LLM_API_KEY).toBeUndefined();
    });

    it("exige URL, clé et modèle pour le fournisseur réel", () => {
        expect(() => loadEnv({ ...base, LLM_PROVIDER: "openai-compatible" })).toThrow(/LLM_BASE_URL.*\n.*LLM_API_KEY.*\n.*LLM_MODEL/s);
    });

    it("refuse une URL de fournisseur en HTTP non local", () => {
        expect(() =>
            loadEnv({ ...base, LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: "http://llm.example.test/v1", LLM_API_KEY: FAKE_KEY, LLM_MODEL: "m" }),
        ).toThrow(/HTTPS/);
    });

    it("n'inclut jamais la valeur de la clé dans un message d'erreur de configuration", () => {
        try {
            loadEnv({ ...base, LLM_PROVIDER: "openai-compatible", LLM_API_KEY: FAKE_KEY });
            expect.unreachable();
        } catch (error) {
            expect((error as Error).message).not.toContain(FAKE_KEY);
        }
    });

    it("construit le fournisseur compatible OpenAI à partir de la configuration (sans l'appeler)", () => {
        const env = loadEnv({ ...base, LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: "https://llm.example.test/v1", LLM_API_KEY: FAKE_KEY, LLM_MODEL: "m" });
        const fetchFn = vi.fn<FetchFn>();
        expect(createLlmProvider(env, fetchFn)).toBeInstanceOf(OpenAiCompatibleProvider);
        expect(fetchFn).not.toHaveBeenCalled();
    });
});
