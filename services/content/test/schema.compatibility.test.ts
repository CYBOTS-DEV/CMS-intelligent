import { describe, expect, it } from "vitest";
import { JsonSchemaValidator } from "../src/domain/json-schema.validator.js";

describe("compatibilité du schéma AiParserService avec ContentService", () => {
    it("valide le JSON Schema draft 2020-12 produit par le builder du parser", () => {
        const section = {
            id: "hero",
            label: "Bannière",
            kind: "hero",
            nodeRef: "n1",
            fingerprint: "0123456789abcdef",
            fields: [
                { id: "title", label: "Titre", type: "text", nodeRef: "n2", value: "Bonjour" },
                { id: "description", label: "Description", type: "longText", nodeRef: "n3", value: "Bienvenue." },
                { id: "link", label: "Lien", type: "url", nodeRef: "n4", value: "/contact" },
                { id: "image", label: "Image", type: "image", nodeRef: "n5", value: { src: "/hero.png", alt: "Illustration" } },
                {
                    id: "items",
                    label: "Éléments",
                    type: "list",
                    nodeRef: "n6",
                    itemFields: [{ id: "label", label: "Libellé", type: "text", nodeRef: "n7" }],
                    items: [{ label: "Premier" }],
                },
            ],
        };
        return import(new URL("../../ai-parser/src/schema/schema-builder.js", import.meta.url).href).then(
            ({ SchemaBuilder }) => {
                const built = new SchemaBuilder().build([section], "Page d'accueil");
                const validator = new JsonSchemaValidator();

                expect(() => validator.validate(built.jsonSchema, built.defaults)).not.toThrow();

                const invalidData = structuredClone(built.defaults);
                const hero = invalidData.hero as Record<string, unknown>;
                hero.link = "javascript:alert(1)";
                expect(() => validator.validate(built.jsonSchema, invalidData)).toThrow();

                const unsafeImage = structuredClone(built.defaults);
                const image = (unsafeImage.hero as Record<string, unknown>).image as { src: string; alt: string };
                image.src = "data:image/svg+xml,<svg onload=alert(1)>";
                expect(() => validator.validate(built.jsonSchema, unsafeImage)).toThrow();

                const missingUrlPattern = structuredClone(built.jsonSchema);
                const rootProperties = missingUrlPattern.properties as Record<string, unknown>;
                const heroSchema = rootProperties.hero as { properties: Record<string, Record<string, unknown>> };
                delete heroSchema.properties.link!.pattern;
                expect(() => validator.validate(missingUrlPattern, built.defaults)).toThrow();

                const schemaWithDefault = structuredClone(built.jsonSchema);
                const defaultRootProperties = schemaWithDefault.properties as Record<string, unknown>;
                const defaultHero = defaultRootProperties.hero as { properties: Record<string, Record<string, unknown>> };
                defaultHero.properties.image!.default = { src: "/fallback.png", alt: "Illustration" };
                expect(() => validator.validate(schemaWithDefault, built.defaults)).not.toThrow();
            },
        );
    });
});
