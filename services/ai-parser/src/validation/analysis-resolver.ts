import type {
    AnalysisWarning,
    LlmAnalysis,
    LlmListField,
    LlmScalarField,
    ScalarFieldType,
    SectionKind,
} from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";
import { isSafeUrl } from "../domain/safe-url.js";
import {
    fingerprint,
    isDescendantOrSelf,
    type OutlineNode,
    type PageOutline,
    relativeTagPath,
    resolveTagPath,
    type TagStep,
} from "../extraction/html-outline.extractor.js";

export type ImageValue = { src: string; alt: string };
export type ScalarValue = string | ImageValue;

export interface ResolvedScalarField {
    type: ScalarFieldType;
    id: string;
    label: string;
    nodeRef: string;
    value: ScalarValue;
}

export interface ResolvedListField {
    type: "list";
    id: string;
    label: string;
    nodeRef: string;
    itemFields: Omit<ResolvedScalarField, "value">[];
    items: Record<string, ScalarValue>[];
}

export type ResolvedField = ResolvedScalarField | ResolvedListField;

export interface ResolvedSection {
    id: string;
    label: string;
    kind: SectionKind;
    nodeRef: string;
    fingerprint: string;
    fields: ResolvedField[];
}

export interface ResolvedAnalysis {
    sections: ResolvedSection[];
    warnings: AnalysisWarning[];
}

// ---------------------------------------------------------------- Identifiants

/** Normalise un identifiant proposé par le LLM en camelCase ASCII ([a-z][a-zA-Z0-9]*). */
export function toCamelId(raw: string, fallback: string): string {
    const words = raw
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean);
    let id = words
        .map((word, index) => (index === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : word.charAt(0).toUpperCase() + word.slice(1)))
        .join("");
    if (!/^[a-z]/.test(id)) id = id ? `f${id.charAt(0).toUpperCase()}${id.slice(1)}` : fallback;
    return id.slice(0, LIMITS.idMaxLength - 4);
}

/** Garantit l'unicité dans une portée (suffixes 2, 3…). */
class UniqueIds {
    private readonly used = new Set<string>();
    take(id: string): string {
        let candidate = id;
        for (let n = 2; this.used.has(candidate); n++) candidate = `${id}${n}`;
        this.used.add(candidate);
        return candidate;
    }
}

// ---------------------------------------------------------------- Valeurs

type Extraction = { ok: true; type: ScalarFieldType; value: ScalarValue; warning?: string } | { ok: false; reason: string };

/** Extrait la valeur par défaut d'un champ depuis le DOM et vérifie la compatibilité du type. */
function extractValue(type: ScalarFieldType, node: OutlineNode): Extraction {
    switch (type) {
        case "text":
        case "longText": {
            if (node.tag === "img" || !node.text) return { ok: false, reason: "l'élément ne contient pas de texte" };
            if (type === "text" && node.text.length > LIMITS.textMaxLength) {
                const long = extractValue("longText", node);
                return long.ok ? { ...long, warning: long.warning ?? "texte long : type « longText » appliqué" } : long;
            }
            if (node.text.length > LIMITS.longTextMaxLength) {
                return { ok: true, type, value: node.text.slice(0, LIMITS.longTextMaxLength), warning: "texte tronqué" };
            }
            return { ok: true, type, value: node.text };
        }
        case "url": {
            const href = node.attrs.href;
            if (node.tag !== "a" || href === undefined) return { ok: false, reason: "l'élément n'est pas un lien" };
            if (!isSafeUrl(href)) return { ok: false, reason: "URL refusée (schéma non autorisé ou format invalide)" };
            return { ok: true, type, value: href };
        }
        case "image": {
            const src = node.attrs.src;
            if (node.tag !== "img" || src === undefined) return { ok: false, reason: "l'élément n'est pas une image" };
            if (!isSafeUrl(src)) return { ok: false, reason: "URL d'image refusée (schéma non autorisé ou format invalide)" };
            return { ok: true, type, value: { src, alt: (node.attrs.alt ?? "").slice(0, LIMITS.altMaxLength) } };
        }
    }
}

// ---------------------------------------------------------------- Résolution

/** Enregistre un avertissement et renvoie null (élément écarté). */
type Warn = (code: string, message: string, path?: string) => null;

/**
 * Validation SÉMANTIQUE de la réponse du LLM contre le DOM réellement extrait :
 * références existantes, champs à l'intérieur de leur section, types compatibles avec l'élément,
 * URL sûres, pas de doublon. Les éléments incohérents sont écartés avec un avertissement
 * (résultat « partial ») ; les valeurs par défaut viennent du DOM, jamais du texte du LLM.
 */
export class AnalysisResolver {
    resolve(analysis: LlmAnalysis, outline: PageOutline): ResolvedAnalysis {
        const warnings: AnalysisWarning[] = [];
        const warn: Warn = (code, message, path) => {
            warnings.push({ code, message: message.slice(0, 500), ...(path ? { path: path.slice(0, 200) } : {}) });
            return null;
        };
        const sectionIds = new UniqueIds();
        const sections: ResolvedSection[] = [];

        analysis.sections.forEach((section, sIndex) => {
            const sPath = `sections[${sIndex}]`;
            const node = outline.nodes.get(section.nodeRef);
            if (!node) return warn("SECTION_NODE_NOT_FOUND", "Section ignorée : élément introuvable.", sPath);
            const overlaps = sections.some(
                (other) => isDescendantOrSelf(outline, node.ref, other.nodeRef) || isDescendantOrSelf(outline, other.nodeRef, node.ref),
            );
            if (overlaps) return warn("SECTION_OVERLAP", "Section ignorée : elle chevauche une autre section.", sPath);

            const fieldIds = new UniqueIds();
            const seen = new Set<string>();
            const fields: ResolvedField[] = [];
            section.fields.forEach((field, fIndex) => {
                const fPath = `${sPath}.fields[${fIndex}]`;
                const resolved =
                    field.type === "list"
                        ? this.resolveList(field, node, outline, fPath, warn)
                        : this.resolveScalar(field, node.ref, outline, fPath, warn);
                if (!resolved) return;
                const key = `${resolved.type === "list" ? "list" : resolved.type}:${resolved.nodeRef}`;
                if (seen.has(key)) return warn("DUPLICATE_FIELD", "Champ ignoré : doublon d'un champ existant.", fPath);
                seen.add(key);
                resolved.id = fieldIds.take(toCamelId(field.id, `field${fIndex + 1}`));
                fields.push(resolved);
            });

            if (fields.length === 0) return warn("SECTION_WITHOUT_FIELDS", "Section ignorée : aucun champ éditable valide.", sPath);
            sections.push({
                id: sectionIds.take(toCamelId(section.id, `section${sIndex + 1}`)),
                label: section.label,
                kind: section.kind,
                nodeRef: node.ref,
                fingerprint: fingerprint(node),
                fields,
            });
        });
        return { sections, warnings };
    }

    private resolveScalar(
        field: LlmScalarField,
        containerRef: string,
        outline: PageOutline,
        path: string,
        warn: Warn,
    ): ResolvedScalarField | null {
        const node = outline.nodes.get(field.nodeRef);
        if (!node) return warn("FIELD_NODE_NOT_FOUND", "Champ ignoré : élément introuvable.", path);
        if (!isDescendantOrSelf(outline, node.ref, containerRef)) {
            return warn("FIELD_OUTSIDE_SECTION", "Champ ignoré : l'élément est hors de sa section.", path);
        }
        const extraction = extractValue(field.type, node);
        if (!extraction.ok) return warn("FIELD_TYPE_MISMATCH", `Champ ignoré : ${extraction.reason}.`, path);
        if (extraction.warning) warn("FIELD_ADJUSTED", `Champ ajusté : ${extraction.warning}.`, path);
        return { type: extraction.type, id: field.id, label: field.label, nodeRef: node.ref, value: extraction.value };
    }

    private resolveList(
        field: LlmListField,
        section: OutlineNode,
        outline: PageOutline,
        path: string,
        warn: Warn,
    ): ResolvedListField | null {
        const container = outline.nodes.get(field.nodeRef);
        if (!container) return warn("FIELD_NODE_NOT_FOUND", "Liste ignorée : conteneur introuvable.", path);
        if (!isDescendantOrSelf(outline, container.ref, section.ref)) {
            return warn("FIELD_OUTSIDE_SECTION", "Liste ignorée : le conteneur est hors de sa section.", path);
        }

        // Éléments de la liste : descendants stricts du conteneur, uniques, non imbriqués entre eux.
        const itemRefs: string[] = [];
        for (const ref of field.itemNodeRefs) {
            const valid =
                outline.nodes.has(ref) &&
                ref !== container.ref &&
                isDescendantOrSelf(outline, ref, container.ref) &&
                !itemRefs.some((other) => isDescendantOrSelf(outline, ref, other) || isDescendantOrSelf(outline, other, ref));
            if (valid) itemRefs.push(ref);
            else warn("LIST_ITEM_INVALID", `Élément de liste ignoré (${ref.slice(0, 10)}).`, path);
        }
        const [firstItem] = itemRefs;
        if (!firstItem) return warn("LIST_WITHOUT_ITEMS", "Liste ignorée : aucun élément valide.", path);

        // Champs décrits sur le premier élément, puis appliqués aux autres par chemin relatif.
        const itemIds = new UniqueIds();
        const seen = new Set<string>();
        const itemFields: (Omit<ResolvedScalarField, "value"> & { path: TagStep[] })[] = [];
        field.itemFields.forEach((itemField, index) => {
            const fPath = `${path}.itemFields[${index}]`;
            const resolved = this.resolveScalar(itemField, firstItem, outline, fPath, warn);
            if (!resolved) return;
            const key = `${resolved.type}:${resolved.nodeRef}`;
            if (seen.has(key)) return warn("DUPLICATE_FIELD", "Champ ignoré : doublon d'un champ existant.", fPath);
            seen.add(key);
            const relPath = relativeTagPath(outline, resolved.nodeRef, firstItem) ?? [];
            itemFields.push({
                type: resolved.type,
                id: itemIds.take(toCamelId(itemField.id, `field${index + 1}`)),
                label: resolved.label,
                nodeRef: resolved.nodeRef,
                path: relPath,
            });
        });
        if (itemFields.length === 0) return warn("LIST_WITHOUT_FIELDS", "Liste ignorée : aucun champ valide.", path);

        const items: Record<string, ScalarValue>[] = [];
        itemRefs.forEach((itemRef, index) => {
            const item: Record<string, ScalarValue> = {};
            for (const itemField of itemFields) {
                const target = resolveTagPath(outline, itemRef, itemField.path);
                const extraction = target ? extractValue(itemField.type, target) : null;
                // Le type doit rester identique d'un élément à l'autre (schéma commun).
                if (!extraction?.ok || extraction.type !== itemField.type) {
                    return warn("LIST_ITEM_MISMATCH", `Élément ${index + 1} ignoré : structure différente du premier élément.`, path);
                }
                item[itemField.id] = extraction.value;
            }
            items.push(item);
        });
        if (items.length === 0) return warn("LIST_WITHOUT_ITEMS", "Liste ignorée : aucun élément exploitable.", path);

        return {
            type: "list",
            id: field.id,
            label: field.label,
            nodeRef: container.ref,
            itemFields: itemFields.map(({ path: _path, ...rest }) => rest),
            items,
        };
    }
}
