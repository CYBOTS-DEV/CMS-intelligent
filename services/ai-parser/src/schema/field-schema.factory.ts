import { z } from "zod";
import type { SectionKind } from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";
import { SAFE_URL_PATTERN } from "../domain/safe-url.js";
import { SAFE_IMAGE_URL_PATTERN } from "@cms-intelligent/shared";
import type { ResolvedField } from "../validation/analysis-resolver.js";

/** Métadonnées publiées dans le JSON Schema (mots-clés d'annotation « x-cms-* » déclarés à Ajv). */
export interface CmsSchemaMeta {
    title?: string;
    description?: string;
    "x-cms-field"?: ResolvedField["type"];
    "x-cms-section"?: SectionKind;
    [key: string]: unknown;
}

export type CmsRegistry = z.core.$ZodRegistry<CmsSchemaMeta>;

const urlSchema = () => z.string().min(1).max(LIMITS.urlMaxLength).regex(SAFE_URL_PATTERN);
const imageUrlSchema = () => z.string().min(1).max(LIMITS.urlMaxLength).regex(SAFE_IMAGE_URL_PATTERN);

/**
 * Factory : construit le type Zod correspondant à chaque type de champ détecté.
 * Ajouter un nouveau type de champ = ajouter un cas ici (principe ouvert/fermé côté appelants).
 */
export class FieldSchemaFactory {
    constructor(private readonly registry: CmsRegistry) {}

    create(field: ResolvedField): z.ZodType {
        const meta = (schema: z.ZodType) => schema.register(this.registry, { title: field.label, "x-cms-field": field.type });
        switch (field.type) {
            case "text":
                return meta(z.string().min(1).max(LIMITS.textMaxLength));
            case "longText":
                return meta(z.string().max(LIMITS.longTextMaxLength));
            case "url":
                return meta(urlSchema());
            case "image":
                return meta(z.object({ src: imageUrlSchema(), alt: z.string().max(LIMITS.altMaxLength) }).strict());
            case "list": {
                const shape: Record<string, z.ZodType> = {};
                for (const itemField of field.itemFields) shape[itemField.id] = this.create({ ...itemField, value: "" });
                return meta(z.array(z.object(shape).strict()).max(LIMITS.maxListItems));
            }
        }
    }
}
