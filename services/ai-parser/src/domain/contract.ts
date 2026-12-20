import { z } from "zod";
import { JSON_SCHEMA_DIALECT } from "@cms-intelligent/shared";
import { LIMITS } from "./limits.js";

/**
 * Contrats du parser IA.
 *  1. `LlmAnalysisSchema` : réponse structurée attendue du LLM (donnée NON fiable, validée strictement).
 *  2. `ParseResultSchema` : résultat renvoyé par l'API et transmis au futur générateur de formulaires.
 */

export const SECTION_KINDS = [
    "hero",
    "features",
    "pricing",
    "testimonials",
    "faq",
    "cta",
    "navigation",
    "footer",
    "other",
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const SCALAR_FIELD_TYPES = ["text", "longText", "url", "image"] as const;
export const FIELD_TYPES = [...SCALAR_FIELD_TYPES, "list"] as const;
export type ScalarFieldType = (typeof SCALAR_FIELD_TYPES)[number];
export type FieldType = (typeof FIELD_TYPES)[number];

/** Référence d'un élément de l'arborescence extraite (n1, n2…). */
export const nodeRefSchema = z.string().regex(/^n\d{1,6}$/, "référence de nœud invalide");

/** Libellé lisible : ni balise, ni caractère de contrôle (il pourra être affiché dans l'interface). */
export const labelSchema = z
    .string()
    .trim()
    .min(1)
    .max(LIMITS.labelMaxLength)
    // Rejet volontaire des caractères de contrôle dans les libellés produits par l'IA.
    // eslint-disable-next-line no-control-regex
    .refine((value) => !/[<>\x00-\x1f\x7f]/.test(value), "caractères interdits dans le libellé");

/** Identifiant proposé par le LLM, normalisé ensuite en camelCase. */
const rawIdSchema = z.string().trim().min(1).max(80);

// ---------------------------------------------------------------- 1. Réponse du LLM

const scalarFieldShape = { id: rawIdSchema, label: labelSchema, nodeRef: nodeRefSchema };

const llmScalarFieldSchemas = [
    z.object({ type: z.literal("text"), ...scalarFieldShape }).strict(),
    z.object({ type: z.literal("longText"), ...scalarFieldShape }).strict(),
    z.object({ type: z.literal("url"), ...scalarFieldShape }).strict(),
    z.object({ type: z.literal("image"), ...scalarFieldShape }).strict(),
] as const;

export const LlmScalarFieldSchema = z.discriminatedUnion("type", [...llmScalarFieldSchemas]);

export const LlmListFieldSchema = z
    .object({
        type: z.literal("list"),
        ...scalarFieldShape,
        itemNodeRefs: z.array(nodeRefSchema).min(1).max(LIMITS.maxListItems),
        itemFields: z.array(LlmScalarFieldSchema).min(1).max(LIMITS.maxItemFields),
    })
    .strict();

export const LlmFieldSchema = z.discriminatedUnion("type", [...llmScalarFieldSchemas, LlmListFieldSchema]);

export const LlmSectionSchema = z
    .object({
        id: rawIdSchema,
        label: labelSchema,
        kind: z.enum(SECTION_KINDS),
        nodeRef: nodeRefSchema,
        fields: z.array(LlmFieldSchema).min(1).max(LIMITS.maxFieldsPerSection),
    })
    .strict();

export const LlmAnalysisSchema = z
    .object({ sections: z.array(LlmSectionSchema).max(LIMITS.maxSections) })
    .strict();

export type LlmScalarField = z.infer<typeof LlmScalarFieldSchema>;
export type LlmListField = z.infer<typeof LlmListFieldSchema>;
export type LlmField = z.infer<typeof LlmFieldSchema>;
export type LlmSection = z.infer<typeof LlmSectionSchema>;
export type LlmAnalysis = z.infer<typeof LlmAnalysisSchema>;

// ---------------------------------------------------------------- 2. Résultat du parser

export const fieldIdSchema = z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/)
    .max(LIMITS.idMaxLength);

export const FieldDescriptorSchema = z
    .object({
        id: fieldIdSchema,
        label: labelSchema,
        type: z.enum(SCALAR_FIELD_TYPES),
        /** Nœud source (pour une liste : nœud dans le PREMIER élément). */
        nodeRef: nodeRefSchema,
    })
    .strict();

export const ListFieldDescriptorSchema = z
    .object({
        id: fieldIdSchema,
        label: labelSchema,
        type: z.literal("list"),
        nodeRef: nodeRefSchema,
        itemCount: z.number().int().min(1).max(LIMITS.maxListItems),
        itemFields: z.array(FieldDescriptorSchema).min(1).max(LIMITS.maxItemFields),
    })
    .strict();

export const AnyFieldDescriptorSchema = z.union([FieldDescriptorSchema, ListFieldDescriptorSchema]);

export const SectionDescriptorSchema = z
    .object({
        id: fieldIdSchema,
        label: labelSchema,
        kind: z.enum(SECTION_KINDS),
        nodeRef: nodeRefSchema,
        /** Empreinte de la position structurelle de la section (voir README). */
        fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
        fields: z.array(AnyFieldDescriptorSchema).min(1).max(LIMITS.maxFieldsPerSection),
    })
    .strict();

export const WarningSchema = z
    .object({
        code: z.string().regex(/^[A-Z_]+$/),
        message: z.string().max(500),
        path: z.string().max(200).optional(),
    })
    .strict();

export { JSON_SCHEMA_DIALECT };

export const ParseResultSchema = z
    .object({
        analysisId: z.uuid(),
        createdAt: z.iso.datetime(),
        status: z.enum(["complete", "partial"]),
        siteName: z.string().max(LIMITS.siteNameMaxLength).optional(),
        source: z
            .object({ kind: z.literal("html"), chars: z.number().int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
            .strict(),
        promptVersion: z.string(),
        provider: z.object({ name: z.string(), model: z.string() }).strict(),
        jsonSchemaDialect: z.literal(JSON_SCHEMA_DIALECT),
        sections: z.array(SectionDescriptorSchema).min(1).max(LIMITS.maxSections),
        jsonSchema: z.record(z.string(), z.unknown()),
        defaults: z.record(z.string(), z.record(z.string(), z.unknown())),
        warnings: z.array(WarningSchema),
        stats: z
            .object({
                elements: z.number().int().min(0),
                outlineChars: z.number().int().min(0),
                outlineTruncated: z.boolean(),
                sections: z.number().int().min(0),
                fields: z.number().int().min(0),
                durationMs: z.number().int().min(0),
            })
            .strict(),
    })
    .strict();

export type FieldDescriptor = z.infer<typeof FieldDescriptorSchema>;
export type ListFieldDescriptor = z.infer<typeof ListFieldDescriptorSchema>;
export type AnyFieldDescriptor = z.infer<typeof AnyFieldDescriptorSchema>;
export type SectionDescriptor = z.infer<typeof SectionDescriptorSchema>;
export type AnalysisWarning = z.infer<typeof WarningSchema>;
export type ParseResult = z.infer<typeof ParseResultSchema>;

// ---------------------------------------------------------------- 3. Entrée de l'API

export const createAnalyzeRequestSchema = (maxHtmlChars: number) =>
    z
        .object({
            html: z
                .string()
                .min(1, "Le HTML est requis.")
                .max(maxHtmlChars, `Le HTML dépasse la limite de ${maxHtmlChars} caractères.`),
            siteName: labelSchema.optional(),
        })
        .strict();

export type AnalyzeRequest = z.infer<ReturnType<typeof createAnalyzeRequestSchema>>;
