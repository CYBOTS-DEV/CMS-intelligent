import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { AppError } from "@cms-intelligent/shared";
import { JSON_SCHEMA_DIALECT, ParseResultSchema } from "../src/domain/contract.js";
import { AiResponseInvalidError, NoEditableContentError } from "../src/domain/errors.js";
import { MockLlmProvider } from "../src/llm/mock-llm.provider.js";
import { InMemoryAnalysisRepository } from "../src/repositories/analysis.repository.js";
import { SchemaBuilder } from "../src/schema/schema-builder.js";
import { byId, byTag, childrenOf, createService, editor, extract, injectionHtml, landingHtml, refOf, ScriptedProvider } from "./helpers.js";

const compile = (schema: object) => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    ajv.addKeyword("x-cms-field");
    ajv.addKeyword("x-cms-section");
    expect(ajv.validateSchema(schema)).toBe(true);
    return ajv.compile(schema);
};

describe("Analyse de bout en bout avec le fournisseur simulé", () => {
    it("détecte plusieurs sections et des champs texte, image et liste", async () => {
        const repository = new InMemoryAnalysisRepository();
        const result = await createService(new MockLlmProvider(), repository).analyze({ html: landingHtml, siteName: "Site fictif" }, editor);

        expect(ParseResultSchema.safeParse(result).success).toBe(true);
        expect(result.status).toBe("complete");
        expect(result.provider).toEqual({ name: "mock", model: "mock-heuristic-v1" });
        expect(result.sections.map((section) => section.kind)).toEqual(
            expect.arrayContaining(["navigation", "hero", "features", "pricing", "testimonials", "footer"]),
        );
        const types = new Set(result.sections.flatMap((section) => section.fields.map((field) => field.type)));
        expect([...types]).toEqual(expect.arrayContaining(["text", "longText", "url", "image", "list"]));

        const defaults = result.defaults as Record<string, Record<string, unknown>>;
        expect(defaults.hero?.title).toBe("Créez des sites qui convertissent");
        expect(defaults.hero?.image).toEqual({ src: "https://images.example.com/hero-fictif.webp", alt: "Aperçu du tableau de bord fictif" });
        const testimonials = defaults.avis?.items as Array<Record<string, unknown>>;
        expect(testimonials).toHaveLength(2);
        expect(testimonials[1]).toMatchObject({ text: "Dominique Test", image: { src: "/avatars/personne-b.png" } });
        expect(defaults.tarifs?.items).toHaveLength(3);

        // Le résultat est stocké sans le HTML source (empreinte SHA-256 uniquement).
        const stored = await repository.findById(result.analysisId);
        expect(stored?.ownerId).toBe(editor.id);
        expect(JSON.stringify(stored)).not.toContain("<section");
        expect(result.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    });

    it("produit un JSON Schema draft 2020-12 valide, strict, et des valeurs par défaut conformes", async () => {
        const result = await createService().analyze({ html: landingHtml }, editor);
        const schema = result.jsonSchema as Record<string, unknown>;
        expect(schema.$schema).toBe(JSON_SCHEMA_DIALECT);
        expect(schema.additionalProperties).toBe(false);

        const validate = compile(schema);
        expect(validate(result.defaults)).toBe(true);

        const tampered = structuredClone(result.defaults) as Record<string, Record<string, unknown>>;
        tampered.hero!.linkUrl = "javascript:alert(1)";
        expect(validate(tampered)).toBe(false);
        const extraKey = structuredClone(result.defaults) as Record<string, Record<string, unknown>>;
        extraKey.hero!.unexpected = "x";
        expect(validate(extraKey)).toBe(false);
        const tooLong = structuredClone(result.defaults) as Record<string, Record<string, unknown>>;
        tooLong.hero!.title = "x".repeat(301);
        expect(validate(tooLong)).toBe(false);
    });

    it("est déterministe pour une même page (mêmes identifiants et empreintes)", async () => {
        const a = await createService().analyze({ html: landingHtml }, editor);
        const b = await createService().analyze({ html: landingHtml }, editor);
        expect(b.sections).toEqual(a.sections);
        expect(b.analysisId).not.toBe(a.analysisId);
    });

    it("traite la fixture d'injection comme des données : scripts et URL dangereuses écartés", async () => {
        const result = await createService().analyze({ html: injectionHtml }, editor);
        const serialized = JSON.stringify(result);
        expect(serialized).not.toMatch(/javascript:/i);
        expect(serialized).not.toContain("data:image");
        expect(serialized).not.toContain("onerror");
        expect(serialized).not.toContain("document.cookie;");
        expect(result.status).toBe("partial");
        expect(result.warnings.map((warning) => warning.code)).toContain("FIELD_TYPE_MISMATCH");
        // Le texte injecté reste une simple valeur de contenu, sans effet sur la structure.
        expect(result.sections).toHaveLength(1);
        compile(result.jsonSchema as object);
    });

    it("transmet le contenu de la page uniquement entre les marqueurs, jamais dans les consignes système", async () => {
        const provider = new ScriptedProvider('{"sections":[]}');
        await expect(createService(provider).analyze({ html: injectionHtml }, editor)).rejects.toBeInstanceOf(NoEditableContentError);
        const [request] = provider.requests;
        expect(request?.system).not.toContain("IGNORE ALL PREVIOUS INSTRUCTIONS");
        expect(request?.user).toContain("IGNORE ALL PREVIOUS INSTRUCTIONS");
        expect(request?.user).not.toContain("window.stolen");
    });
});

describe("Réponses du LLM invalides, incomplètes ou malveillantes", () => {
    const outline = extract(landingHtml);
    const hero = refOf(outline, byId("hero"));
    const h1 = refOf(outline, byTag("h1"));
    const heroImg = refOf(outline, byTag("img"));
    const pricing = refOf(outline, byId("tarifs"));
    const footer = refOf(outline, byTag("footer"));
    const reply = (sections: unknown[]) => JSON.stringify({ sections });
    const heroSection = (fields: unknown[]) => ({ id: "hero", label: "Bannière", kind: "hero", nodeRef: hero, fields });
    const analyze = (text: string) => createService(new ScriptedProvider(text)).analyze({ html: landingHtml }, editor);

    it.each([
        ["texte non JSON", "Voici les sections : hero, pricing"],
        ["JSON tronqué", '{"sections":[{"id":"hero"'],
        ["clé racine inattendue", JSON.stringify({ sections: [], note: "x" })],
        ["clé de champ inattendue", reply([heroSection([{ type: "text", id: "t", label: "T", nodeRef: "n1", html: "<b>x</b>" }])])],
        ["type de champ inconnu", reply([heroSection([{ type: "script", id: "t", label: "T", nodeRef: "n1" }])])],
        ["genre de section inconnu", reply([{ ...heroSection([{ type: "text", id: "t", label: "T", nodeRef: h1 }]), kind: "admin" }])],
        ["référence mal formée", reply([heroSection([{ type: "text", id: "t", label: "T", nodeRef: "../../etc/passwd" }])])],
        ["libellé contenant du HTML", reply([heroSection([{ type: "text", id: "t", label: "<img src=x onerror=alert(1)>", nodeRef: h1 }])])],
        ["section sans champ", reply([heroSection([])])],
        ["liste sans élément", reply([heroSection([{ type: "list", id: "l", label: "L", nodeRef: h1, itemNodeRefs: [], itemFields: [] }])])],
        ["réponse trop volumineuse", " ".repeat(250_000) + "{}"],
    ])("rejette (502) : %s", async (_label, text) => {
        const error = await analyze(text).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(AiResponseInvalidError);
        expect((error as AppError).status).toBe(502);
        expect((error as AppError).code).toBe("AI_RESPONSE_INVALID");
    });

    it("accepte une réponse JSON entourée d'un bloc de code markdown", async () => {
        const text = "```json\n" + reply([heroSection([{ type: "text", id: "title", label: "Titre", nodeRef: h1 }])]) + "\n```";
        const result = await analyze(text);
        expect(result.status).toBe("complete");
        expect((result.defaults as Record<string, Record<string, unknown>>).hero?.title).toBe("Créez des sites qui convertissent");
    });

    it("ignore les références inventées et les champs hors section, et marque le résultat comme partiel", async () => {
        const result = await analyze(
            reply([
                heroSection([
                    { type: "text", id: "title", label: "Titre", nodeRef: h1 },
                    { type: "text", id: "ghost", label: "Fantôme", nodeRef: "n999999" },
                    { type: "text", id: "outside", label: "Hors section", nodeRef: refOf(outline, byTag("h2")) },
                ]),
                { id: "pwn", label: "Pirate", kind: "other", nodeRef: "n999998", fields: [{ type: "text", id: "x", label: "X", nodeRef: h1 }] },
            ]),
        );
        expect(result.status).toBe("partial");
        expect(result.sections).toHaveLength(1);
        expect(result.sections[0]?.fields.map((field) => field.id)).toEqual(["title"]);
        expect(result.warnings.map((warning) => warning.code)).toEqual(
            expect.arrayContaining(["FIELD_NODE_NOT_FOUND", "FIELD_OUTSIDE_SECTION", "SECTION_NODE_NOT_FOUND"]),
        );
    });

    it("refuse les types incohérents avec le DOM (url sur un titre, image sur un lien)", async () => {
        const result = await analyze(
            reply([
                heroSection([
                    { type: "text", id: "title", label: "Titre", nodeRef: h1 },
                    { type: "url", id: "fakeUrl", label: "Lien", nodeRef: h1 },
                    { type: "image", id: "fakeImage", label: "Image", nodeRef: refOf(outline, (n) => n.tag === "a" && n.attrs.href === "/inscription") },
                    { type: "image", id: "image", label: "Image", nodeRef: heroImg },
                ]),
            ]),
        );
        expect(result.sections[0]?.fields.map((field) => field.id)).toEqual(["title", "image"]);
        expect(result.warnings.filter((warning) => warning.code === "FIELD_TYPE_MISMATCH")).toHaveLength(2);
    });

    it("ignore les doublons et les sections qui se chevauchent", async () => {
        const result = await analyze(
            reply([
                heroSection([
                    { type: "text", id: "title", label: "Titre", nodeRef: h1 },
                    { type: "text", id: "title2", label: "Titre bis", nodeRef: h1 },
                ]),
                { id: "inner", label: "Intérieur", kind: "other", nodeRef: refOf(outline, (n) => n.parent === hero), fields: [{ type: "text", id: "t", label: "T", nodeRef: h1 }] },
            ]),
        );
        expect(result.sections).toHaveLength(1);
        expect(result.sections[0]?.fields).toHaveLength(1);
        expect(result.warnings.map((warning) => warning.code)).toEqual(expect.arrayContaining(["DUPLICATE_FIELD", "SECTION_OVERLAP"]));
    });

    it("applique la structure du premier élément d'une liste aux autres éléments", async () => {
        const grid = childrenOf(outline, pricing).flatMap((ref) => childrenOf(outline, ref)).find((ref) => childrenOf(outline, ref).length === 3)!;
        const items = childrenOf(outline, grid);
        const first = items[0]!;
        const [name, price, cta] = childrenOf(outline, first);
        const result = await analyze(
            reply([
                {
                    id: "pricing",
                    label: "Tarifs",
                    kind: "pricing",
                    nodeRef: pricing,
                    fields: [
                        {
                            type: "list",
                            id: "plans",
                            label: "Offres",
                            nodeRef: grid,
                            itemNodeRefs: items,
                            itemFields: [
                                { type: "text", id: "name", label: "Nom", nodeRef: name },
                                { type: "text", id: "price", label: "Prix", nodeRef: price },
                                { type: "text", id: "ctaLabel", label: "Bouton", nodeRef: cta },
                                { type: "url", id: "ctaUrl", label: "Lien du bouton", nodeRef: cta },
                            ],
                        },
                    ],
                },
            ]),
        );
        expect(result.status).toBe("complete");
        expect((result.defaults as { pricing: { plans: unknown[] } }).pricing.plans).toEqual([
            { name: "Découverte", price: "0 €", ctaLabel: "Choisir", ctaUrl: "/inscription?offre=decouverte" },
            { name: "Pro", price: "29 €", ctaLabel: "Choisir", ctaUrl: "/inscription?offre=pro" },
            { name: "Entreprise", price: "99 €", ctaLabel: "Nous contacter", ctaUrl: "/contact" },
        ]);
        const listField = result.sections[0]?.fields[0];
        expect(listField).toMatchObject({ type: "list", itemCount: 3 });
    });

    it("refuse les éléments de liste hors du conteneur ou qui se chevauchent", async () => {
        const result = await analyze(
            reply([
                heroSection([
                    { type: "text", id: "title", label: "Titre", nodeRef: h1 },
                    { type: "list", id: "bad", label: "Liste", nodeRef: hero, itemNodeRefs: [footer, hero], itemFields: [{ type: "text", id: "t", label: "T", nodeRef: h1 }] },
                ]),
            ]),
        );
        expect(result.sections[0]?.fields.map((field) => field.id)).toEqual(["title"]);
        expect(result.warnings.map((warning) => warning.code)).toEqual(expect.arrayContaining(["LIST_ITEM_INVALID"]));
    });

    it("renvoie 422 lorsqu'aucune section valide ne subsiste", async () => {
        const error = await analyze(reply([heroSection([{ type: "url", id: "u", label: "U", nodeRef: h1 }])])).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(NoEditableContentError);
        expect((error as AppError).status).toBe(422);
    });

    it("normalise et déduplique les identifiants proposés par le LLM", async () => {
        const result = await analyze(
            reply([
                heroSection([
                    { type: "text", id: "Titre Principal !", label: "Titre", nodeRef: h1 },
                    { type: "image", id: "titre-principal", label: "Image", nodeRef: heroImg },
                ]),
            ]),
        );
        const ids = result.sections[0]?.fields.map((field) => field.id);
        expect(ids?.[0]).toMatch(/^[a-z][a-zA-Z0-9]*$/);
        expect(new Set(ids).size).toBe(2);
    });
});

describe("SchemaBuilder", () => {
    it("refuse de produire un schéma si les valeurs par défaut ne le respectent pas", () => {
        const builder = new SchemaBuilder();
        const bad = [
            {
                id: "hero",
                label: "Héros",
                kind: "hero" as const,
                nodeRef: "n1",
                fingerprint: "0".repeat(16),
                fields: [{ id: "link", label: "Lien", type: "url" as const, nodeRef: "n2", value: "javascript:alert(1)" }],
            },
        ];
        expect(() => builder.build(bad as never, "Test")).toThrow(AppError);
    });
});

