import { createHash } from "node:crypto";
import { type ChildNode, isTag, isText } from "domhandler";
import { parseDocument } from "htmlparser2";
import type { AnalysisWarning } from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";

/** Élément conservé dans l'arborescence analysée. */
export interface OutlineNode {
    /** Référence stable POUR CETTE ANALYSE uniquement (ordre du document : n1, n2…). */
    ref: string;
    tag: string;
    /** Attributs utiles seulement (liste blanche) — jamais d'attribut on*, style ou data-*. */
    attrs: Readonly<Record<string, string>>;
    /** Texte visible normalisé (descendants compris), tronqué à LIMITS.nodeTextChars. */
    text: string;
    /** Vrai si l'élément porte lui-même du texte (et pas seulement via des blocs enfants). */
    ownText: boolean;
    parent: string | null;
    children: string[];
    /** Profondeur parmi les éléments conservés (0 = racine). */
    level: number;
    /** Chemin structurel (balises, rang parmi les frères de même balise, id) servant à l'empreinte. */
    structuralPath: string;
}

export interface PageOutline {
    nodes: ReadonlyMap<string, OutlineNode>;
    roots: readonly string[];
    warnings: AnalysisWarning[];
}

/** Éléments ignorés avec tout leur contenu : jamais exécutés, jamais transmis au LLM. */
const SKIPPED = new Set([
    "head", "title", "meta", "link", "base", "script", "style", "noscript", "template", "iframe", "frame",
    "frameset", "object", "embed", "applet", "svg", "math", "canvas", "audio", "video", "source", "track",
    "map", "input", "select", "textarea", "option", "datalist",
]);

/** Éléments « transparents » : leur texte et leurs enfants sont rattachés au parent. */
const TRANSPARENT = new Set([
    "html", "body", "b", "strong", "em", "i", "u", "s", "small", "mark", "code", "sup", "sub", "br",
    "wbr", "abbr", "time", "kbd", "q", "cite", "bdi", "bdo", "data", "var", "del", "ins", "font",
]);

const KEPT_ATTRIBUTES = ["id", "class", "role", "aria-label", "href", "src", "alt"] as const;

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

interface TextBuffer {
    parts: string[];
    length: number;
    ownText: boolean;
}

const append = (buffer: TextBuffer, value: string) => {
    if (buffer.length >= LIMITS.nodeTextChars) return;
    const chunk = value.slice(0, LIMITS.nodeTextChars - buffer.length);
    buffer.parts.push(chunk);
    buffer.length += chunk.length;
};

/**
 * Transforme un instantané HTML (DOM rendu ou fichier HTML) en arborescence simplifiée.
 * Analyse purement syntaxique (htmlparser2) : aucun script n'est exécuté, aucune ressource
 * externe n'est chargée, aucun réseau n'est utilisé.
 */
export class HtmlOutlineExtractor {
    extract(html: string): PageOutline {
        const document = parseDocument(html, { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true });
        const nodes = new Map<string, OutlineNode>();
        const roots: string[] = [];
        const siblingCounters = new Map<string, Map<string, number>>();
        let count = 0;
        let tooManyElements = false;
        let tooDeep = false;

        const walk = (children: ChildNode[], buffer: TextBuffer, parent: OutlineNode | null, depth: number) => {
            for (const child of children) {
                if (isText(child)) {
                    if (/\S/.test(child.data)) buffer.ownText = true;
                    append(buffer, child.data);
                    continue;
                }
                if (!isTag(child)) continue; // commentaires, CDATA, directives : ignorés
                const tag = child.name.toLowerCase();
                if (SKIPPED.has(tag)) continue;
                if (depth >= LIMITS.maxDepth) {
                    tooDeep = true;
                    continue;
                }
                if (TRANSPARENT.has(tag)) {
                    append(buffer, " ");
                    walk(child.children, buffer, parent, depth + 1);
                    append(buffer, " ");
                    continue;
                }
                if (count >= LIMITS.maxElements) {
                    tooManyElements = true;
                    continue;
                }

                const ref = `n${++count}`;
                const attrs: Record<string, string> = {};
                for (const name of KEPT_ATTRIBUTES) {
                    const value = child.attribs[name];
                    if (value !== undefined) attrs[name] = value.trim().slice(0, LIMITS.urlMaxLength);
                }
                const counterKey = parent?.ref ?? "#root";
                const counters = siblingCounters.get(counterKey) ?? new Map<string, number>();
                siblingCounters.set(counterKey, counters);
                const rank = (counters.get(tag) ?? 0) + 1;
                counters.set(tag, rank);
                const segment = `${tag}${attrs.id ? `#${attrs.id.slice(0, 64)}` : ""}:${rank}`;

                const node: OutlineNode = {
                    ref,
                    tag,
                    attrs,
                    text: "",
                    ownText: false,
                    parent: parent?.ref ?? null,
                    children: [],
                    level: parent ? parent.level + 1 : 0,
                    structuralPath: parent ? `${parent.structuralPath}>${segment}` : segment,
                };
                nodes.set(ref, node);
                if (parent) parent.children.push(ref);
                else roots.push(ref);

                const inner: TextBuffer = { parts: [], length: 0, ownText: false };
                walk(child.children, inner, node, depth + 1);
                node.text = normalize(inner.parts.join(""));
                node.ownText = inner.ownText;
                append(buffer, ` ${node.text} `);
            }
        };

        walk(document.children, { parts: [], length: 0, ownText: false }, null, 0);

        const warnings: AnalysisWarning[] = [];
        if (tooManyElements) {
            warnings.push({
                code: "ELEMENT_LIMIT_REACHED",
                message: `Seuls les ${LIMITS.maxElements} premiers éléments ont été analysés.`,
            });
        }
        if (tooDeep) {
            warnings.push({
                code: "DEPTH_LIMIT_REACHED",
                message: `Les éléments au-delà d'une profondeur de ${LIMITS.maxDepth} ont été ignorés.`,
            });
        }
        return { nodes, roots, warnings };
    }
}

// ---------------------------------------------------------------- Outils de navigation

export const isDescendantOrSelf = (outline: PageOutline, ref: string, ancestorRef: string): boolean => {
    let current: string | null = ref;
    while (current) {
        if (current === ancestorRef) return true;
        current = outline.nodes.get(current)?.parent ?? null;
    }
    return false;
};

/** Étape d'un chemin relatif : balise + rang parmi les frères de même balise (plus robuste qu'un indice). */
export interface TagStep {
    tag: string;
    rank: number;
}

/** Chemin relatif d'un nœud depuis un ancêtre ; null si ce n'est pas un descendant. */
export const relativeTagPath = (outline: PageOutline, ref: string, ancestorRef: string): TagStep[] | null => {
    const path: TagStep[] = [];
    let current = outline.nodes.get(ref);
    while (current && current.ref !== ancestorRef) {
        const parent = current.parent ? outline.nodes.get(current.parent) : undefined;
        if (!parent) return null;
        const node = current;
        const sameTag = parent.children.filter((child) => outline.nodes.get(child)?.tag === node.tag);
        path.unshift({ tag: node.tag, rank: sameTag.indexOf(node.ref) + 1 });
        current = parent;
    }
    return current ? path : null;
};

export const resolveTagPath = (outline: PageOutline, ancestorRef: string, path: readonly TagStep[]): OutlineNode | null => {
    let current = outline.nodes.get(ancestorRef);
    for (const step of path) {
        if (!current) return null;
        const matches = current.children.filter((child) => outline.nodes.get(child)?.tag === step.tag);
        const next = matches[step.rank - 1];
        current = next ? outline.nodes.get(next) : undefined;
    }
    return current ?? null;
};

/** Empreinte de 16 caractères hexadécimaux, stable tant que la structure HTML ne change pas. */
export const fingerprint = (node: OutlineNode): string =>
    createHash("sha256").update(node.structuralPath).digest("hex").slice(0, 16);
