import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppProviders } from "../src/app/app";
import { AppRoutes } from "../src/app/app-routes";
import { ApiClient } from "../src/model/api-client";
import { ApiError } from "../src/model/api-error";
import type { Content, ContentModel, ContentSite, ContentSnapshot, UpdateContentInput, UploadedMedia } from "../src/model/content.model";
import type { AuditEvent, AuditModel, AuditPage } from "../src/model/audit.model";
import type { AiParserModel, AnalyzeInput, AnalyzerCapabilities, ParseResult } from "../src/model/ai-parser.model";
import type { AuthModel, LoginInput } from "../src/model/auth.model";
import type { HealthModel } from "../src/model/health.model";
import type { PlatformHealth, User } from "../src/model/types";
import type { Dependencies } from "../src/presenters/dependencies";

export const ADMIN: User = { id: "u1", name: "Alice Martin", email: "alice@example.test", role: "admin" };
export const EDITOR: User = { id: "u2", name: "Éric Dupont", email: "eric@example.test", role: "editor" };
export const USER: User = { id: "u3", name: "Camille User", email: "user@example.test", role: "user" };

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

export class FakeAuditModel implements AuditModel {
    result: AuditPage = { events: [], pagination: { page: 1, limit: 25, total: 0, pages: 0 } };
    error: Error | null = null;
    calls: Array<{ page: number; limit: number }> = [];

    async list(page: number, limit: number): Promise<AuditPage> {
        this.calls.push({ page, limit });
        if (this.error) throw this.error;
        const events: AuditEvent[] = structuredClone(this.result.events);
        return { ...structuredClone(this.result), events };
    }
}

export class FakeContentModel implements ContentModel {
    contents: Content[];
    sites: ContentSite[] = [];
    createCalls: ContentSnapshot[] = [];
    updateCalls: Array<{ id: string; input: UpdateContentInput }> = [];
    publishCalls: Array<{ id: string; expectedVersion: number }> = [];
    unpublishCalls: string[] = [];
    uploadCalls: Array<{ siteId: string; file: File }> = [];
    listError: Error | null = null;
    getError: Error | null = null;
    saveError: Error | null = null;

    constructor(contents: Content[] = []) {
        this.contents = structuredClone(contents);
    }

    async list(): Promise<Content[]> {
        if (this.listError) throw this.listError;
        return structuredClone(this.contents);
    }

    async listSites(): Promise<ContentSite[]> {
        return structuredClone(this.sites);
    }

    async get(id: string): Promise<Content> {
        if (this.getError) throw this.getError;
        const content = this.contents.find((item) => item.id === id);
        if (!content) throw new ApiError(404, "NOT_FOUND", "Contenu introuvable.");
        return structuredClone(content);
    }

    async create(input: ContentSnapshot): Promise<Content> {
        if (this.saveError) throw this.saveError;
        this.createCalls.push(structuredClone(input));
        const now = new Date().toISOString();
        const content: Content = {
            ...structuredClone(input),
            id: `content-${this.contents.length + 1}`,
            ownerId: EDITOR.id,
            version: 1,
            status: "draft",
            createdAt: now,
            updatedAt: now,
        };
        this.contents.push(content);
        return structuredClone(content);
    }

    async update(id: string, input: UpdateContentInput): Promise<Content> {
        if (this.saveError) throw this.saveError;
        this.updateCalls.push({ id, input: structuredClone(input) });
        const index = this.contents.findIndex((item) => item.id === id);
        if (index < 0) throw new ApiError(404, "NOT_FOUND", "Contenu introuvable.");
        const current = this.contents[index]!;
        if (current.version !== input.expectedVersion) throw new ApiError(409, "CONTENT_VERSION_CONFLICT", "Version obsolète.");
        const snapshot: ContentSnapshot = {
            title: input.title,
            ...(input.siteName ? { siteName: input.siteName } : {}),
            ...(input.siteId ? { siteId: input.siteId } : {}),
            contentType: input.contentType ?? "page",
            jsonSchema: structuredClone(input.jsonSchema),
            data: structuredClone(input.data),
        };
        const updated: Content = {
            ...current,
            ...snapshot,
            status: "draft",
            version: current.version + 1,
            updatedAt: new Date().toISOString(),
        };
        if (!input.siteName) delete updated.siteName;
        if (!input.siteId) delete updated.siteId;
        this.contents[index] = updated;
        return structuredClone(updated);
    }

    async publish(id: string, expectedVersion: number): Promise<Content> {
        this.publishCalls.push({ id, expectedVersion });
        const content = this.contents.find((item) => item.id === id);
        if (!content) throw new ApiError(404, "NOT_FOUND", "Contenu introuvable.");
        if (content.version !== expectedVersion) throw new ApiError(409, "CONTENT_VERSION_CONFLICT", "Version obsolète.");
        if (!content.siteId) throw new ApiError(400, "VALIDATION_ERROR", "Associez un site.");
        const published: Content = {
            ...content,
            status: "published",
            publishedSnapshot: {
                siteId: content.siteId,
                contentType: content.contentType ?? "page",
                title: content.title,
                data: structuredClone(content.data),
                version: content.version,
                publishedAt: new Date().toISOString(),
            },
        };
        this.contents[this.contents.indexOf(content)] = published;
        return structuredClone(published);
    }

    async unpublish(id: string): Promise<Content> {
        this.unpublishCalls.push(id);
        const index = this.contents.findIndex((item) => item.id === id);
        const content = this.contents[index];
        if (!content) throw new ApiError(404, "NOT_FOUND", "Contenu introuvable.");
        const updated = { ...content, status: "draft" as const };
        delete updated.publishedSnapshot;
        this.contents[index] = updated;
        return structuredClone(updated);
    }

    async uploadMedia(siteId: string, file: File): Promise<{ media: UploadedMedia; url: string }> {
        this.uploadCalls.push({ siteId, file });
        const media: UploadedMedia = {
            id: "00000000-0000-4000-8000-000000000001",
            siteId,
            mimeType: file.type,
            size: file.size,
            createdBy: EDITOR.id,
            createdAt: new Date().toISOString(),
        };
        return { media, url: `/api/content/public/v1/media/${media.id}` };
    }
}

export const SAMPLE_CONTENT_SCHEMA: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    title: "Démo fictive",
    properties: {
        hero: {
            type: "object",
            title: "Hero",
            "x-cms-section": "hero",
            required: ["title", "image"],
            additionalProperties: false,
            properties: {
                title: { type: "string", minLength: 1, maxLength: 300, title: "Titre", "x-cms-field": "text" },
                image: {
                    type: "object",
                    title: "Image",
                    "x-cms-field": "image",
                    required: ["src", "alt"],
                    additionalProperties: false,
                    properties: {
                        src: {
                            type: "string",
                            minLength: 1,
                            maxLength: 2048,
                            pattern: "^(?:https?:\\/\\/[^\\s]+|\\/(?!\\/)[^\\s]+)$",
                        },
                        alt: { type: "string", maxLength: 300 },
                    },
                },
            },
        },
        avis: {
            type: "object",
            title: "Témoignages",
            "x-cms-section": "testimonials",
            required: ["items"],
            additionalProperties: false,
            properties: {
                items: {
                    type: "array",
                    title: "Témoignages",
                    "x-cms-field": "list",
                    maxItems: 20,
                    items: {
                        type: "object",
                        required: ["quote"],
                        additionalProperties: false,
                        properties: {
                            quote: { type: "string", maxLength: 5000, title: "Citation", "x-cms-field": "longText" },
                        },
                    },
                },
            },
        },
    },
    required: ["hero", "avis"],
    additionalProperties: false,
};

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
    jsonSchema: SAMPLE_CONTENT_SCHEMA,
    defaults: {
        hero: { title: "<b>Titre fictif</b>", image: { src: "https://images.example.test/hero.webp", alt: "Illustration" } },
        avis: { items: [{ quote: "Un service remarquable." }, { quote: "Très bonne expérience." }] },
    },
    warnings: [],
    stats: { elements: 20, outlineChars: 800, outlineTruncated: false, sections: 2, fields: 3, durationMs: 5 },
};

export function renderApp(path: string, deps: Partial<Dependencies> = {}) {
    const full: Dependencies = {
        api: new ApiClient({ fetch: () => Promise.reject(new Error("réseau désactivé en test")) }),
        auth: new FakeAuthModel(),
        health: new FakeHealthModel(),
        audit: new FakeAuditModel(),
        aiParser: new FakeAiParserModel(),
        content: new FakeContentModel(),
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