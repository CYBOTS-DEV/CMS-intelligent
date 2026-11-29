/**
 * Démonstration en ligne de commande du parser avec le fournisseur SIMULÉ (aucun appel réseau, aucune clé).
 * Usage : pnpm --filter @cms-intelligent/ai-parser-service demo:parse [chemin.html]
 * Par défaut : la fixture fictive test/fixtures/lovable-landing.html.
 * Le fournisseur réel n'est volontairement pas utilisable ici.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { silentLogger } from "@cms-intelligent/shared";
import { HtmlOutlineExtractor } from "../extraction/html-outline.extractor.js";
import { MockLlmProvider } from "../llm/mock-llm.provider.js";
import { PromptBuilder } from "../prompt/prompt-builder.js";
import { InMemoryAnalysisRepository } from "../repositories/analysis.repository.js";
import { SchemaBuilder } from "../schema/schema-builder.js";
import { AnalysisService } from "../services/analysis.service.js";
import { AnalysisResolver } from "../validation/analysis-resolver.js";
import { LlmResponseParser } from "../validation/llm-response.parser.js";

// `pnpm run demo:parse -- fichier.html` transmet aussi le séparateur `--`.
const [argPath] = process.argv.slice(2).filter((arg) => arg !== "--");
const path = argPath ?? fileURLToPath(new URL("../../test/fixtures/lovable-landing.html", import.meta.url));
const html = readFileSync(path, "utf8");

const service = new AnalysisService({
    extractor: new HtmlOutlineExtractor(),
    promptBuilder: new PromptBuilder(),
    llm: new MockLlmProvider(),
    responseParser: new LlmResponseParser(),
    resolver: new AnalysisResolver(),
    schemaBuilder: new SchemaBuilder(),
    repository: new InMemoryAnalysisRepository(),
    logger: silentLogger,
    maxOutputTokens: 4096,
});

const result = await service.analyze({ html, siteName: "Démonstration fictive" }, { id: "demo", role: "editor" });
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
