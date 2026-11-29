import { createHash, randomUUID } from "node:crypto";
import { AppError, type AuthenticatedUser, type Logger } from "@cms-intelligent/shared";
import {
    type AnalyzeRequest,
    type AnyFieldDescriptor,
    JSON_SCHEMA_DIALECT,
    type ParseResult,
    ParseResultSchema,
} from "../domain/contract.js";
import { NoEditableContentError } from "../domain/errors.js";
import type { HtmlOutlineExtractor } from "../extraction/html-outline.extractor.js";
import type { LlmProvider } from "../llm/llm-provider.js";
import { PROMPT_VERSION, type PromptBuilder } from "../prompt/prompt-builder.js";
import type { AnalysisRepository } from "../repositories/analysis.repository.js";
import type { SchemaBuilder } from "../schema/schema-builder.js";
import type { AnalysisResolver } from "../validation/analysis-resolver.js";
import type { LlmResponseParser } from "../validation/llm-response.parser.js";

export interface AnalysisServiceDeps {
    extractor: HtmlOutlineExtractor;
    promptBuilder: PromptBuilder;
    llm: LlmProvider;
    responseParser: LlmResponseParser;
    resolver: AnalysisResolver;
    schemaBuilder: SchemaBuilder;
    repository: AnalysisRepository;
    logger: Logger;
    maxOutputTokens: number;
    now?: () => Date;
    newId?: () => string;
}

/**
 * Orchestration d'une analyse (chaque étape est une dépendance injectée, à responsabilité unique) :
 * extraction HTML -> prompt -> LLM -> validation structurelle -> validation contre le DOM -> JSON Schema -> stockage.
 * Journalisation minimale : identifiants, tailles, durées et compteurs ; jamais le HTML ni la réponse du LLM.
 */
export class AnalysisService {
    constructor(private readonly deps: AnalysisServiceDeps) {}

    async analyze(request: AnalyzeRequest, user: AuthenticatedUser, signal?: AbortSignal): Promise<ParseResult> {
        const { deps } = this;
        const started = Date.now();
        const analysisId = (deps.newId ?? randomUUID)();

        const outline = deps.extractor.extract(request.html);
        if (outline.nodes.size === 0) {
            throw new NoEditableContentError("Le HTML fourni ne contient aucun élément exploitable.");
        }
        const prompt = deps.promptBuilder.build(outline);
        const completion = await deps.llm.complete({
            system: prompt.system,
            user: prompt.user,
            maxOutputTokens: deps.maxOutputTokens,
            ...(signal ? { signal } : {}),
        });
        const analysis = deps.responseParser.parse(completion.text);
        const resolved = deps.resolver.resolve(analysis, outline);

        const warnings = [...outline.warnings, ...resolved.warnings];
        if (prompt.outlineTruncated) {
            warnings.unshift({ code: "OUTLINE_TRUNCATED", message: "Page volumineuse : seule une partie a été transmise à l'IA." });
        }
        if (resolved.sections.length === 0) {
            throw new NoEditableContentError("Aucune zone éditable valide n'a été identifiée.", { warnings: warnings.slice(0, 50) });
        }

        const { jsonSchema, defaults } = deps.schemaBuilder.build(resolved.sections, request.siteName ?? "Contenu du site");
        const sections = resolved.sections.map((section) => ({
            id: section.id,
            label: section.label,
            kind: section.kind,
            nodeRef: section.nodeRef,
            fingerprint: section.fingerprint,
            fields: section.fields.map(
                (field): AnyFieldDescriptor =>
                    field.type === "list"
                        ? {
                              id: field.id,
                              label: field.label,
                              type: "list",
                              nodeRef: field.nodeRef,
                              itemCount: field.items.length,
                              itemFields: field.itemFields,
                          }
                        : { id: field.id, label: field.label, type: field.type, nodeRef: field.nodeRef },
            ),
        }));

        const parsed = ParseResultSchema.safeParse({
            analysisId,
            createdAt: (deps.now ?? (() => new Date()))().toISOString(),
            status: warnings.length > 0 ? "partial" : "complete",
            ...(request.siteName ? { siteName: request.siteName } : {}),
            source: { kind: "html", chars: request.html.length, sha256: createHash("sha256").update(request.html).digest("hex") },
            promptVersion: PROMPT_VERSION,
            provider: { name: deps.llm.name, model: completion.model.slice(0, 100) },
            jsonSchemaDialect: JSON_SCHEMA_DIALECT,
            sections,
            jsonSchema,
            defaults,
            warnings: warnings.slice(0, 200),
            stats: {
                elements: outline.nodes.size,
                outlineChars: prompt.outlineChars,
                outlineTruncated: prompt.outlineTruncated,
                sections: sections.length,
                fields: sections.reduce((total, section) => total + section.fields.length, 0),
                durationMs: Date.now() - started,
            },
        } satisfies ParseResult);
        // Le résultat lui-même est vérifié par son contrat avant d'être renvoyé ou stocké.
        if (!parsed.success) throw new AppError(500, "RESULT_INVALID", "Le résultat de l'analyse est invalide.");
        const result = parsed.data;

        await deps.repository.save({ ownerId: user.id, result });
        deps.logger.info("Analyse terminée", {
            analysisId,
            userId: user.id,
            provider: deps.llm.name,
            htmlChars: request.html.length,
            status: result.status,
            sections: result.stats.sections,
            fields: result.stats.fields,
            warnings: result.warnings.length,
            durationMs: result.stats.durationMs,
        });
        return result;
    }
}
