import { readFileSync } from "node:fs";
import { silentLogger } from "@cms-intelligent/shared";
import { HtmlOutlineExtractor, type OutlineNode, type PageOutline } from "../src/extraction/html-outline.extractor.js";
import type { LlmProvider, LlmRequest, LlmResponse } from "../src/llm/llm-provider.js";
import { MockLlmProvider } from "../src/llm/mock-llm.provider.js";
import { PromptBuilder } from "../src/prompt/prompt-builder.js";
import { type AnalysisRepository, InMemoryAnalysisRepository } from "../src/repositories/analysis.repository.js";
import { SchemaBuilder } from "../src/schema/schema-builder.js";
import { AnalysisService } from "../src/services/analysis.service.js";
import { AnalysisResolver } from "../src/validation/analysis-resolver.js";
import { LlmResponseParser } from "../src/validation/llm-response.parser.js";

export const loadFixture = (name: string): string =>
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

export const landingHtml = loadFixture("lovable-landing.html");
export const injectionHtml = loadFixture("prompt-injection.html");

export const extract = (html: string): PageOutline => new HtmlOutlineExtractor().extract(html);

/** Retrouve la référence d'un nœud de l'arborescence (évite de coder en dur n1, n2…). */
export function refOf(outline: PageOutline, predicate: (node: OutlineNode) => boolean, index = 0): string {
    const found = [...outline.nodes.values()].filter(predicate)[index];
    if (!found) throw new Error("Nœud introuvable dans la fixture");
    return found.ref;
}

export const byId = (id: string) => (node: OutlineNode) => node.attrs.id === id;
export const byTag = (tag: string) => (node: OutlineNode) => node.tag === tag;
export const childrenOf = (outline: PageOutline, ref: string): string[] => outline.nodes.get(ref)?.children ?? [];

/** Fournisseur scripté : simule un LLM qui renvoie exactement la réponse donnée (y compris malveillante). */
export class ScriptedProvider implements LlmProvider {
    readonly name = "scripted";
    readonly requests: LlmRequest[] = [];

    constructor(private readonly reply: string | ((request: LlmRequest) => string | Promise<string>)) {}

    async complete(request: LlmRequest): Promise<LlmResponse> {
        this.requests.push(request);
        const text = typeof this.reply === "string" ? this.reply : await this.reply(request);
        return { text, model: "scripted-v1" };
    }
}

export function createService(llm: LlmProvider = new MockLlmProvider(), repository: AnalysisRepository = new InMemoryAnalysisRepository()) {
    return new AnalysisService({
        extractor: new HtmlOutlineExtractor(),
        promptBuilder: new PromptBuilder(),
        llm,
        responseParser: new LlmResponseParser(),
        resolver: new AnalysisResolver(),
        schemaBuilder: new SchemaBuilder(),
        repository,
        logger: silentLogger,
        maxOutputTokens: 4096,
    });
}

export const editor = { id: "editor-1", role: "editor" as const };
