import type { LlmField, LlmScalarField, LlmSection, SectionKind } from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";
import { AiTimeoutError } from "../domain/errors.js";
import { type ParsedOutlineLine, parseRenderedOutline } from "../prompt/outline-format.js";
import { OUTLINE_BEGIN, OUTLINE_END } from "../prompt/prompt-builder.js";
import type { LlmProvider, LlmRequest, LlmResponse } from "./llm-provider.js";

interface MockNode extends ParsedOutlineLine {
    children: MockNode[];
}

const SECTION_TAGS = new Set(["section", "header", "footer", "nav", "article", "aside"]);
const SECTION_ROLES = new Set(["banner", "contentinfo", "navigation", "region"]);

const KIND_LABELS: Record<SectionKind, string> = {
    hero: "Bannière principale",
    features: "Fonctionnalités",
    pricing: "Tarifs",
    testimonials: "Témoignages",
    faq: "Questions fréquentes",
    cta: "Appel à l'action",
    navigation: "Navigation",
    footer: "Pied de page",
    other: "Section",
};

const KIND_HINTS: [SectionKind, RegExp][] = [
    ["pricing", /pricing|tarif|plans?\b|prix|offres?\b/],
    ["testimonials", /testimonial|t[eé]moign|reviews?\b|avis\b/],
    ["faq", /\bfaq\b|questions?/],
    ["features", /feature|fonctionnalit|avantage|benefit|services?\b/],
    ["hero", /hero|banner|banni[eè]re/],
    ["cta", /\bcta\b|contact|newsletter|signup|inscription/],
];

/**
 * Fournisseur SIMULÉ (aucun réseau, aucune clé, aucun coût) : il relit l'arborescence contenue dans le
 * prompt, comme le ferait un LLM, et applique des heuristiques déterministes (balises sémantiques,
 * id/classes, éléments répétés). Il sert aux tests et à la démonstration du parcours complet ;
 * sa qualité d'analyse ne préjuge PAS de celle d'un vrai modèle.
 */
export class MockLlmProvider implements LlmProvider {
    readonly name = "mock";
    static readonly MODEL = "mock-heuristic-v1";

    async complete(request: LlmRequest): Promise<LlmResponse> {
        if (request.signal?.aborted) throw new AiTimeoutError();
        const roots = buildTree(parseRenderedOutline(extractOutline(request.user)));
        const sections: LlmSection[] = [];
        let heroFound = false;
        for (const node of findSections(roots)) {
            const kind = guessKind(node, heroFound);
            heroFound ||= kind === "hero";
            const fields = collectSectionFields(node).slice(0, LIMITS.maxFieldsPerSection);
            if (fields.length === 0) continue;
            sections.push({
                id: node.attrs.id ?? kind,
                label: KIND_LABELS[kind],
                kind,
                nodeRef: node.ref,
                fields,
            });
        }
        return { text: JSON.stringify({ sections: sections.slice(0, LIMITS.maxSections) }), model: MockLlmProvider.MODEL };
    }
}

function extractOutline(user: string): string {
    const begin = new RegExp(`${OUTLINE_BEGIN} ([0-9a-f]+)>>>\\n`).exec(user);
    if (!begin) return "";
    const start = begin.index + begin[0].length;
    const end = user.indexOf(`\n${OUTLINE_END} ${begin[1]}>>>`, start);
    return user.slice(start, end === -1 ? undefined : end);
}

function buildTree(lines: ParsedOutlineLine[]): MockNode[] {
    const roots: MockNode[] = [];
    const stack: MockNode[] = [];
    for (const line of lines) {
        const node: MockNode = { ...line, children: [] };
        while (stack.length > 0 && stack[stack.length - 1]!.level >= node.level) stack.pop();
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(node);
        else roots.push(node);
        stack.push(node);
    }
    return roots;
}

/** Sections = éléments sémantiques les plus externes (on ne descend pas dans une section trouvée). */
function findSections(nodes: MockNode[]): MockNode[] {
    const found: MockNode[] = [];
    for (const node of nodes) {
        if (SECTION_TAGS.has(node.tag) || SECTION_ROLES.has(node.attrs.role ?? "")) found.push(node);
        else found.push(...findSections(node.children));
    }
    return found;
}

function guessKind(node: MockNode, heroFound: boolean): SectionKind {
    if (node.tag === "footer" || node.attrs.role === "contentinfo") return "footer";
    if (node.tag === "nav" || node.attrs.role === "navigation") return "navigation";
    const hint = `${node.attrs.id ?? ""} ${node.attrs.class ?? ""} ${node.attrs["aria-label"] ?? ""}`.toLowerCase();
    for (const [kind, pattern] of KIND_HINTS) if (pattern.test(hint)) return kind;
    if (node.tag === "header") return containsTag(node, "h1") ? "hero" : "navigation";
    if (!heroFound && containsTag(node, "h1")) return "hero";
    return "other";
}

const containsTag = (node: MockNode, tag: string): boolean =>
    node.children.some((child) => child.tag === tag || containsTag(child, tag));

const hasContent = (node: MockNode): boolean =>
    Boolean(node.text) || node.tag === "img" || node.children.some(hasContent);

/** Conteneur de liste : au moins 2 enfants de même balise, structurés (ou au moins 3 éléments simples). */
function isListContainer(node: MockNode): boolean {
    const [first, ...rest] = node.children;
    if (!first || rest.length === 0) return false;
    if (!node.children.every((child) => child.tag === first.tag && hasContent(child))) return false;
    return node.children.length >= 3 || node.children.every((child) => child.children.length > 0);
}

class FieldNamer {
    private readonly labels = new Map<string, number>();
    label(base: string): string {
        const count = (this.labels.get(base) ?? 0) + 1;
        this.labels.set(base, count);
        return count === 1 ? base : `${base} ${count}`;
    }
}

function collectSectionFields(section: MockNode): LlmField[] {
    const fields: LlmField[] = [];
    const namer = new FieldNamer();
    let lists = 0;
    const visit = (node: MockNode) => {
        if (isListContainer(node)) {
            const itemFields = collectScalarFields(node.children[0]!, new FieldNamer(), true).slice(0, LIMITS.maxItemFields);
            if (itemFields.length > 0) {
                lists += 1;
                fields.push({
                    type: "list",
                    id: lists === 1 ? "items" : `items${lists}`,
                    label: namer.label("Éléments"),
                    nodeRef: node.ref,
                    itemNodeRefs: node.children.slice(0, LIMITS.maxListItems).map((child) => child.ref),
                    itemFields,
                });
                return;
            }
        }
        const scalar = scalarFieldsFor(node, namer, fields.length === 0);
        if (scalar) {
            fields.push(...scalar);
            return;
        }
        node.children.forEach(visit);
    };
    section.children.forEach(visit);
    return fields;
}

function collectScalarFields(root: MockNode, namer: FieldNamer, includeRoot: boolean): LlmScalarField[] {
    const fields: LlmScalarField[] = [];
    const visit = (node: MockNode) => {
        const scalar = scalarFieldsFor(node, namer, fields.length === 0);
        if (scalar) fields.push(...scalar);
        else node.children.forEach(visit);
    };
    if (includeRoot) visit(root);
    else root.children.forEach(visit);
    return fields;
}

/** Champs portés par un nœud ; `undefined` = pas de champ ici, explorer les enfants. */
function scalarFieldsFor(node: MockNode, namer: FieldNamer, first: boolean): LlmScalarField[] | undefined {
    const field = (type: LlmScalarField["type"], id: string, label: string): LlmScalarField => ({
        type,
        id,
        label: namer.label(label),
        nodeRef: node.ref,
    });
    const text = node.text ?? "";
    if (node.tag === "img") return node.attrs.src ? [field("image", "image", "Image")] : [];
    if (node.tag === "a" && node.attrs.href) {
        const label = text || node.children.some((child) => child.text) ? [field("text", "linkLabel", "Texte du lien")] : [];
        return [...label, field("url", "linkUrl", "Lien"), ...collectScalarFields(node, namer, false).filter((f) => f.type === "image")];
    }
    if (node.tag === "button") return text ? [field("text", "buttonLabel", "Texte du bouton")] : undefined;
    if (/^h[1-6]$/.test(node.tag) && text) {
        return [first || node.tag === "h1" ? field("text", "title", "Titre") : field("text", "heading", "Sous-titre")];
    }
    if ((node.tag === "p" || node.tag === "blockquote") && text) {
        return [node.tag === "blockquote" ? field("longText", "quote", "Citation") : field("longText", "description", "Texte")];
    }
    if (text && node.children.length === 0) return [field("text", "text", "Texte")];
    return undefined;
}
