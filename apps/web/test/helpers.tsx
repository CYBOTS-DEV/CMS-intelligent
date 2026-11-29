import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppProviders } from "../src/app/app";
import { AppRoutes } from "../src/app/app-routes";
import { ApiClient } from "../src/model/api-client";
import { ApiError } from "../src/model/api-error";
import type { AiParserModel, AnalyzeInput, AnalyzerCapabilities, ParseResult } from "../src/model/ai-parser.model";
import type { AuthModel, LoginInput } from "../src/model/auth.model";
import type { HealthModel } from "../src/model/health.model";
import type { PlatformHealth, User } from "../src/model/types";
import type { Dependencies } from "../src/presenters/dependencies";

export const ADMIN: User = { id: "u1", name: "Alice Martin", email: "alice@example.test", role: "admin" };
export const EDITOR: User = { id: "u2", name: "Éric Dupont", email: "eric@example.test", role: "editor" };

/** Faux modèle d'authentification (aucun réseau). */
export class FakeAuthModel implements AuthModel {
    session: User | null;
    accounts: Record<string, { password: string; user: User }>;

    constructor(session: User | null = null, accounts: Record<string, { password: string; user: User }> = {}) {
        this.session = session;
        this.accounts = accounts;
    }
    restore = async () => this.session;
    login = async ({ email, password }: LoginInput) => {
        const account = this.accounts[email];
        if (!account || account.password !== password) {
            throw new ApiError(401, "INVALID_CREDENTIALS", "Identifiants invalides.");
        }
        this.session = account.user;
        return account.user;
    };
    logout = async () => {
        this.session = null;
    };
}

export class FakeHealthModel implements HealthModel {
    result: PlatformHealth | Error;

    constructor(result: PlatformHealth | Error = { status: "ok", services: { auth: "up", "ai-parser": "up", content: "up" } }) {
        this.result = result;
    }
    getPlatformHealth = async () => {
        if (this.result instanceof Error) throw this.result;
        return this.result;
    };
}

/** Faux modèle d'analyse IA : renvoie un résultat fixe (fictif) ou une erreur, sans réseau. */
export class FakeAiParserModel implements AiParserModel {
    result: ParseResult | Error;
    calls: AnalyzeInput[] = [];
    capabilities: AnalyzerCapabilities = {
        inputFormats: ["html"],
        urlFetching: false,
        maxHtmlChars: 500_000,
        provider: "mock",
        promptVersion: "test",
        jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    };

    constructor(result: ParseResult | Error = SAMPLE_RESULT) {
        this.result = result;
    }
    getCapabilities = async () => this.capabilities;
    analyze = async (input: AnalyzeInput) => {
        this.calls.push(input);
        if (this.result instanceof Error) throw this.result;
        return this.result;
    };
}

/** Résultat d'analyse fictif (site de démonstration). */
export const SAMPLE_RESULT: ParseResult = {
    analysisId: "00000000-0000-4000-8000-000000000001",
    createdAt: "2025-01-01T00:00:00.000Z",
    status: "complete",
    siteName: "Démo fictive",
    source: { kind: "html", chars: 1200, sha256: "0".repeat(64) },
    promptVersion: "test",
    provider: { name: "mock", model: "mock-heuristic" },
    jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    sections: [
        {
            id: "hero",
            label: "Hero",
            kind: "hero",
            nodeRef: "n3",
            fingerprint: "0123456789abcdef",
            fields: [
                { id: "title", label: "Titre", type: "text", nodeRef: "n4" },
                { id: "image", label: "Image", type: "image", nodeRef: "n5" },
            ],
        },
        {
            id: "avis",
            label: "Avis",
            kind: "testimonials",
            nodeRef: "n9",
            fingerprint: "fedcba9876543210",
            fields: [
                {
                    id: "items",
                    label: "Témoignages",
                    type: "list",
                    nodeRef: "n10",
                    itemCount: 2,
                    itemFields: [{ id: "quote", label: "Citation", type: "longText", nodeRef: "n11" }],
                },
            ],
        },
    ],
    jsonSchema: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", title: "Démo fictive" },
    defaults: { hero: { title: "<b>Titre fictif</b>", image: "https://images.example.test/hero.webp" }, avis: { items: [{}, {}] } },
    warnings: [],
    stats: { elements: 20, outlineChars: 800, outlineTruncated: false, sections: 2, fields: 3, durationMs: 5 },
};

export function renderApp(path: string, deps: Partial<Dependencies> = {}) {
    const full: Dependencies = {
        api: new ApiClient({ fetch: () => Promise.reject(new Error("réseau désactivé en test")) }),
        auth: new FakeAuthModel(),
        health: new FakeHealthModel(),
        aiParser: new FakeAiParserModel(),
        ...deps,
    };
    return render(
        <MemoryRouter initialEntries={[path]}>
            <AppProviders deps={full}>
                <AppRoutes />
            </AppProviders>
        </MemoryRouter>,
    );
}