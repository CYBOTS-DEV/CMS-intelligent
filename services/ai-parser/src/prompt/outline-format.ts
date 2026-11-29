import type { PageOutline } from "../extraction/html-outline.extractor.js";
import { LIMITS } from "../domain/limits.js";

/**
 * Format texte de l'arborescence transmise au LLM : une ligne par élément, indentée selon la profondeur.
 *   n12 <h1 class="text-5xl font-bold"> "Construisez plus vite"
 *   n13 <img src="/hero.png" alt="Capture">
 * Les valeurs sont encodées en JSON : un contenu de page ne peut ni casser la ligne,
 * ni imiter les marqueurs qui délimitent les données dans le prompt.
 */
const RENDERED_ATTRIBUTES = ["id", "class", "role", "aria-label", "href", "src", "alt"] as const;

const truncate = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}…` : value);
const safeTag = (tag: string) => tag.replace(/[^a-z0-9-]/g, "-").slice(0, 32) || "x";

export interface RenderedOutline {
    text: string;
    chars: number;
    truncated: boolean;
}

export function renderOutline(outline: PageOutline, maxChars: number = LIMITS.maxOutlineChars): RenderedOutline {
    const lines: string[] = [];
    let chars = 0;
    let truncated = false;
    // Les références suivent l'ordre du document : on parcourt n1, n2… sans récursion.
    for (const node of outline.nodes.values()) {
        let line = `${"  ".repeat(Math.min(node.level, 40))}${node.ref} <${safeTag(node.tag)}`;
        for (const name of RENDERED_ATTRIBUTES) {
            const value = node.attrs[name];
            if (value) line += ` ${name}=${JSON.stringify(truncate(value, LIMITS.outlineAttrChars))}`;
        }
        line += ">";
        if (node.ownText && node.text) line += ` ${JSON.stringify(truncate(node.text, LIMITS.outlineTextChars))}`;
        if (chars + line.length + 1 > maxChars) {
            truncated = true;
            break;
        }
        lines.push(line);
        chars += line.length + 1;
    }
    return { text: lines.join("\n"), chars, truncated };
}

export interface ParsedOutlineLine {
    ref: string;
    level: number;
    tag: string;
    attrs: Record<string, string>;
    text?: string;
}

const LINE = /^( *)(n\d+) <([a-z0-9-]+)((?: [a-z-]+="(?:[^"\\]|\\.)*")*)>(?: ("(?:[^"\\]|\\.)*"))?$/;
const ATTRIBUTE = / ([a-z-]+)=("(?:[^"\\]|\\.)*")/g;

/** Relit le format ci-dessus (utilisé par le fournisseur simulé, qui « lit » le prompt comme un LLM). */
export function parseRenderedOutline(text: string): ParsedOutlineLine[] {
    const result: ParsedOutlineLine[] = [];
    for (const raw of text.split("\n")) {
        const match = LINE.exec(raw);
        if (!match) continue;
        const [, indent = "", ref = "", tag = "", rawAttrs = "", rawText] = match;
        const attrs: Record<string, string> = {};
        for (const [, name = "", value = '""'] of rawAttrs.matchAll(ATTRIBUTE)) attrs[name] = JSON.parse(value) as string;
        result.push({
            ref,
            level: indent.length / 2,
            tag,
            attrs,
            ...(rawText ? { text: JSON.parse(rawText) as string } : {}),
        });
    }
    return result;
}
