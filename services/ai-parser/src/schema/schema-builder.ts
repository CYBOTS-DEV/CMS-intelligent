import { Ajv2020 } from "ajv/dist/2020.js";
import { z } from "zod";
import { AppError } from "@cms-intelligent/shared";
import type { ResolvedSection, ScalarValue } from "../validation/analysis-resolver.js";
import { type CmsSchemaMeta, FieldSchemaFactory } from "./field-schema.factory.js";

export interface BuiltSchema {
    /** JSON Schema draft 2020-12, vérifié par Ajv. */
    jsonSchema: Record<string, unknown>;
    /** Valeurs actuelles extraites du DOM, conformes au schéma. */
    defaults: Record<string, Record<string, unknown>>;
}

class SchemaGenerationError extends AppError {
    constructor() {
        super(500, "SCHEMA_GENERATION_FAILED", "Le schéma généré est invalide.");
    }
}

/**
 * Construit le schéma de contenu : Zod (source unique) -> JSON Schema 2020-12 via `z.toJSONSchema`,
 * puis double vérification : (1) le schéma est valide pour le méta-schéma 2020-12 (Ajv, mode strict) ;
 * (2) les valeurs par défaut sont acceptées à la fois par Zod et par le JSON Schema compilé.
 */
export class SchemaBuilder {
    private readonly ajv = new Ajv2020({ strict: true, allErrors: true });

    constructor() {
        // Annotations propres au CMS, destinées au futur générateur de formulaires.
        this.ajv.addKeyword({ keyword: "x-cms-field", schemaType: "string" });
        this.ajv.addKeyword({ keyword: "x-cms-section", schemaType: "string" });
    }

    build(sections: readonly ResolvedSection[], title: string): BuiltSchema {
        const registry = z.registry<CmsSchemaMeta>();
        const factory = new FieldSchemaFactory(registry);
        const rootShape: Record<string, z.ZodType> = {};
        const defaults: Record<string, Record<string, unknown>> = {};

        for (const section of sections) {
            const shape: Record<string, z.ZodType> = {};
            const values: Record<string, unknown> = {};
            for (const field of section.fields) {
                shape[field.id] = factory.create(field);
                values[field.id] = field.type === "list" ? field.items : (field.value satisfies ScalarValue);
            }
            rootShape[section.id] = z
                .object(shape)
                .strict()
                .register(registry, { title: section.label, "x-cms-section": section.kind });
            defaults[section.id] = values;
        }
        const root = z.object(rootShape).strict().register(registry, {
            title,
            description: "Contenus éditables détectés par AiParserService (généré automatiquement).",
        });

        const jsonSchema = z.toJSONSchema(root, { target: "draft-2020-12", metadata: registry }) as Record<string, unknown>;

        if (!this.ajv.validateSchema(jsonSchema)) throw new SchemaGenerationError();
        try {
            const validate = this.ajv.compile(jsonSchema);
            if (!validate(defaults) || !root.safeParse(defaults).success) throw new SchemaGenerationError();
        } catch {
            throw new SchemaGenerationError();
        } finally {
            // Ajv met en cache chaque schéma compilé : on le retire pour éviter une croissance mémoire.
            this.ajv.removeSchema(jsonSchema);
        }
        return { jsonSchema, defaults };
    }
}
