import type { ApiClient } from "./api-client";

/** Contrat (côté lecture) du résultat renvoyé par l'AiParserService (`POST /api/ai/analyses`). */
export type SectionKind = "hero" | "features" | "pricing" | "testimonials" | "faq" | "cta" | "navigation" | "footer" | "other";
export type ScalarFieldType = "text" | "longText" | "url" | "image";

export interface FieldDescriptor {
    id: string;
    label: string;
    type: ScalarFieldType;
    nodeRef: string;
}

export interface ListFieldDescriptor {
    id: string;
    label: string;
    type: "list";
    nodeRef: string;
    itemCount: number;
    itemFields: FieldDescriptor[];
}

export type AnyFieldDescriptor = FieldDescriptor | ListFieldDescriptor;

export interface SectionDescriptor {
    id: string;
    label: string;
    kind: SectionKind;
    nodeRef: string;
    fingerprint: string;
    fields: AnyFieldDescriptor[];
}

export interface AnalysisWarning {
    code: string;
    message: string;
    path?: string;
}

export interface ParseResult {
    analysisId: string;
    createdAt: string;
    status: "complete" | "partial";
    siteName?: string;
    source: { kind: "html"; chars: number; sha256: string };
    promptVersion: string;
    provider: { name: string; model: string };
    jsonSchemaDialect: string;
    sections: SectionDescriptor[];
    jsonSchema: Record<string, unknown>;
    defaults: Record<string, Record<string, unknown>>;
    warnings: AnalysisWarning[];
    stats: {
        elements: number;
        outlineChars: number;
        outlineTruncated: boolean;
        sections: number;
        fields: number;
        durationMs: number;
    };
}

export interface AnalyzerCapabilities {
    inputFormats: string[];
    urlFetching: boolean;
    maxHtmlChars: number;
    provider: string;
    promptVersion: string;
    jsonSchemaDialect: string;
}

export interface AnalyzeInput {
    html: string;
    siteName?: string;
}

export interface AiParserModel {
    getCapabilities(signal?: AbortSignal): Promise<AnalyzerCapabilities>;
    analyze(input: AnalyzeInput, signal?: AbortSignal): Promise<ParseResult>;
}

/** Accès HTTP à l'AiParserService via l'API Gateway (`/api/ai/*`, JWT d'accès requis). */
export class HttpAiParserModel implements AiParserModel {
    private readonly api: ApiClient;

    constructor(api: ApiClient) {
        this.api = api;
    }

    getCapabilities(signal?: AbortSignal): Promise<AnalyzerCapabilities> {
        return this.api.request<AnalyzerCapabilities>("/ai/capabilities", signal ? { signal } : {});
    }

    analyze(input: AnalyzeInput, signal?: AbortSignal): Promise<ParseResult> {
        return this.api.request<ParseResult>("/ai/analyses", {
            method: "POST",
            body: input,
            ...(signal ? { signal } : {}),
        });
    }
}
