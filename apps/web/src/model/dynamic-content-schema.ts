import type { ErrorObject, ValidateFunction } from "ajv";
import Ajv2020 from "ajv/dist/2020.js";

export type JsonObject = Record<string, unknown>;
export type DataPath = Array<string | number>;
export type FieldErrors = Record<string, string[]>;
export type ContentValidator = ValidateFunction;

const CMS_FIELD_KEYWORD = "x-cms-field";
const CMS_SECTION_KEYWORD = "x-cms-section";
const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";
const FIELD_TYPES = new Set(["text", "longText", "url", "image", "list"]);

export const isJsonObject = (value: unknown): value is JsonObject =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export function createContentValidator(schema: JsonObject): ContentValidator {
    if (schema.$schema !== JSON_SCHEMA_DIALECT) throw new Error("Dialecte JSON Schema non pris en charge.");

    const ajv = new Ajv2020({ allErrors: true, strict: true });
    ajv.addKeyword({ keyword: CMS_FIELD_KEYWORD, schemaType: "string" });
    ajv.addKeyword({ keyword: CMS_SECTION_KEYWORD, schemaType: "string" });
    return ajv.compile(schema);
}

function clone(value: unknown): unknown {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value)) as unknown;
}

function emptyValue(schema: JsonObject, required: boolean): unknown {
    if (schema.type === "string") return "";
    if (schema.type === "array") {
        const items = isJsonObject(schema.items) ? schema.items : {};
        const minimum = required && typeof schema.minItems === "number" ? schema.minItems : 0;
        return Array.from({ length: minimum }, () => seedValue(items, undefined, false, true));
    }
    if (schema.type === "object") return {};
    return undefined;
}

function seedValue(schema: JsonObject, source: unknown, hasSource: boolean, required: boolean): unknown {
    const hasDefault = Object.hasOwn(schema, "default");
    if (!hasSource && !hasDefault && !required) return undefined;

    const value = hasSource ? source : hasDefault ? clone(schema.default) : emptyValue(schema, required);
    if (schema.type === "object" && isJsonObject(value)) {
        const properties = isJsonObject(schema.properties) ? schema.properties : {};
        const requiredProperties = new Set(Array.isArray(schema.required) ? schema.required.filter((name): name is string => typeof name === "string") : []);
        const seeded: JsonObject = {};
        for (const [key, propertySchema] of Object.entries(properties)) {
            if (!isJsonObject(propertySchema)) continue;
            const hasProperty = Object.hasOwn(value, key);
            const propertyValue = seedValue(propertySchema, value[key], hasProperty, requiredProperties.has(key));
            if (propertyValue !== undefined) seeded[key] = propertyValue;
        }
        return seeded;
    }
    if (schema.type === "array" && Array.isArray(value)) {
        const items = isJsonObject(schema.items) ? schema.items : {};
        return value.map((item) => seedValue(items, item, true, true));
    }
    return value;
}

/** Keeps parser values first, then JSON Schema defaults, and only seeds empty required fields. */
export function initializeContentData(schema: JsonObject, initialData: JsonObject): JsonObject {
    if (schema.type !== "object" || !isJsonObject(schema.properties)) {
        throw new Error("Le schéma de contenu doit décrire un objet racine.");
    }
    const seeded = seedValue(schema, initialData, true, true);
    if (!isJsonObject(seeded)) throw new Error("Impossible d'initialiser les données du contenu.");
    return seeded;
}

export function pointerForPath(path: DataPath): string {
    return path.map((part) => `/${String(part).replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
}

function pointerForError(error: ErrorObject): string {
    if (error.keyword === "required" && typeof error.params.missingProperty === "string") {
        return `${error.instancePath}/${error.params.missingProperty.replaceAll("~", "~0").replaceAll("/", "~1")}`;
    }
    return error.instancePath;
}

function errorMessage(error: ErrorObject): string {
    switch (error.keyword) {
        case "required":
            return "Ce champ est obligatoire.";
        case "minLength":
            return "La valeur est trop courte.";
        case "maxLength":
            return "La valeur dépasse la longueur maximale.";
        case "pattern":
            return "Cette URL ou valeur ne respecte pas le format autorisé.";
        case "minItems":
            return "Ajoutez davantage d’éléments.";
        case "maxItems":
            return "Le nombre maximal d’éléments est atteint.";
        case "type":
            return "Le type de valeur est invalide.";
        case "additionalProperties":
            return "Cette propriété n’est pas autorisée.";
        default:
            return "La valeur ne respecte pas le schéma.";
    }
}

export function collectFieldErrors(errors: ErrorObject[] | null | undefined): FieldErrors {
    const result: FieldErrors = {};
    for (const error of errors ?? []) {
        const path = pointerForError(error);
        (result[path] ??= []).push(errorMessage(error));
    }
    return result;
}

export function sectionEntries(schema: JsonObject): Array<[string, JsonObject]> {
    if (schema.$schema !== JSON_SCHEMA_DIALECT || schema.type !== "object" || !isJsonObject(schema.properties)) {
        throw new Error("Schéma de contenu invalide ou non pris en charge.");
    }
    return Object.entries(schema.properties).map(([id, section]) => {
        if (
            !isJsonObject(section) ||
            section.type !== "object" ||
            !isJsonObject(section.properties) ||
            typeof section[CMS_SECTION_KEYWORD] !== "string"
        ) {
            throw new Error(`La section « ${id} » n’est pas prise en charge.`);
        }
        for (const [fieldId, field] of Object.entries(section.properties)) {
            if (!isJsonObject(field)) throw new Error(`Le champ « ${fieldId} » de la section « ${id} » est invalide.`);
            validateRenderableField(field, fieldId);
        }
        return [id, section];
    });
}

function validateRenderableField(schema: JsonObject, name: string): void {
    const fieldType = assertSupportedField(schema);
    if (fieldType === "image") {
        const properties = schema.properties;
        if (!isJsonObject(properties) || !isJsonObject(properties.src) || !isJsonObject(properties.alt)) {
            throw new Error(`Le champ image « ${name} » doit définir src et alt.`);
        }
        if (properties.src.type !== "string" || properties.alt.type !== "string") {
            throw new Error(`Les valeurs du champ image « ${name} » doivent être du texte.`);
        }
    }
    if (fieldType === "list") {
        const items = schema.items;
        if (!isJsonObject(items) || items.type !== "object" || !isJsonObject(items.properties)) {
            throw new Error(`Le schéma de la liste « ${name} » est invalide.`);
        }
        for (const [itemId, itemField] of Object.entries(items.properties)) {
            if (!isJsonObject(itemField) || assertSupportedField(itemField) === "list") {
                throw new Error(`Le champ « ${itemId} » de la liste « ${name} » n’est pas pris en charge.`);
            }
            validateRenderableField(itemField, itemId);
        }
    }
}

export function assertSupportedField(schema: JsonObject): string {
    const fieldType = schema[CMS_FIELD_KEYWORD];
    if (typeof fieldType !== "string" || !FIELD_TYPES.has(fieldType)) {
        throw new Error("Le schéma contient un type de champ non pris en charge.");
    }
    const expectedType =
        fieldType === "text" || fieldType === "longText" || fieldType === "url"
            ? "string"
            : fieldType === "image"
              ? "object"
              : "array";
    if (schema.type !== expectedType) throw new Error("Le type du champ ne correspond pas au JSON Schema.");
    if (fieldType === "list" && !isJsonObject(schema.items)) throw new Error("Le schéma de la liste est invalide.");
    if (fieldType === "image" && !isJsonObject(schema.properties)) throw new Error("Le schéma de l’image est invalide.");
    return fieldType;
}
