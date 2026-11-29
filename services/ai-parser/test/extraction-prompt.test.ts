import { describe, expect, it } from "vitest";
import { fingerprint } from "../src/extraction/html-outline.extractor.js";
import { LIMITS } from "../src/domain/limits.js";
import { createAnalyzeRequestSchema } from "../src/domain/contract.js";
import { isSafeUrl } from "../src/domain/safe-url.js";
import { renderOutline } from "../src/prompt/outline-format.js";
import { OUTLINE_BEGIN, OUTLINE_END, PromptBuilder } from "../src/prompt/prompt-builder.js";
import { byId, byTag, extract, injectionHtml, landingHtml, refOf } from "./helpers.js";

describe("Validation de l'entrée", () => {
    const schema = createAnalyzeRequestSchema(1000);

    it("accepte un HTML et un nom de site valides", () => {
        expect(schema.parse({ html: "<p>Bonjour</p>", siteName: "Site fictif" })).toEqual({ html: "<p>Bonjour</p>", siteName: "Site fictif" });
    });

    it.each([
        ["HTML vide", { html: "" }],
        ["HTML trop long", { html: "a".repeat(1001) }],
        ["type incorrect", { html: 42 }],
        ["clé inattendue", { html: "<p>x</p>", url: "https://exemple.test" }],
        ["nom de site avec balise", { html: "<p>x</p>", siteName: "<script>" }],
    ])("refuse : %s", (_label, input) => {
        expect(schema.safeParse(input).success).toBe(false);
    });
});

describe("URL sûres", () => {
    it.each(["https://exemple.test/a", "http://exemple.test", "/chemin", "#ancre", "mailto:a@exemple.test", "tel:+33100000000", "image.png"])(
        "accepte %s",
        (url) => expect(isSafeUrl(url)).toBe(true),
    );
    it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "//evil.test", "/\\evil.test", "https://a b", "java\tscript:x", ""])(
        "refuse %j",
        (url) => expect(isSafeUrl(url)).toBe(false),
    );
});

describe("HtmlOutlineExtractor", () => {
    it("extrait la structure utile d'une page Lovable fictive", () => {
        const outline = extract(landingHtml);
        const tags = [...outline.nodes.values()].map((node) => node.tag);
        expect(tags).toContain("section");
        expect(tags).not.toContain("script");
        expect(tags).not.toContain("style");
        expect(tags).not.toContain("head");
        const h1 = outline.nodes.get(refOf(outline, byTag("h1")))!;
        // Le <span> enfant est fusionné : le texte du titre est complet.
        expect(h1.text).toBe("Créez des sites qui convertissent");
        expect(outline.warnings).toEqual([]);
    });

    it("ne conserve ni script, ni gestionnaire d'événement, ni style, ni contenu caché", () => {
        const outline = extract(injectionHtml);
        const nodes = [...outline.nodes.values()];
        expect(nodes.map((node) => node.tag)).not.toEqual(expect.arrayContaining(["script", "iframe", "template", "noscript"]));
        for (const node of nodes) {
            expect(Object.keys(node.attrs).every((name) => ["id", "class", "role", "aria-label", "href", "src", "alt"].includes(name))).toBe(true);
        }
        const allText = nodes.map((node) => node.text).join(" ");
        expect(allText).not.toContain("document.cookie;");
        expect(allText).not.toContain("Contenu de template caché");
        expect(allText).not.toContain("Contenu noscript");
    });

    it("borne le nombre d'éléments et signale la troncature", () => {
        const html = `<div>${"<p>x</p>".repeat(LIMITS.maxElements + 10)}</div>`;
        const outline = extract(html);
        expect(outline.nodes.size).toBeLessThanOrEqual(LIMITS.maxElements);
        expect(outline.warnings.map((warning) => warning.code)).toContain("ELEMENT_LIMIT_REACHED");
    });

    it("borne la profondeur", () => {
        const depth = LIMITS.maxDepth + 20;
        const outline = extract(`${"<div>".repeat(depth)}fin${"</div>".repeat(depth)}`);
        expect(outline.warnings.map((warning) => warning.code)).toContain("DEPTH_LIMIT_REACHED");
    });

    it("produit une empreinte stable indépendante des classes Tailwind", () => {
        const a = extract(landingHtml);
        const b = extract(landingHtml.replaceAll("py-20", "py-24").replaceAll("text-3xl", "text-4xl"));
        const heroA = a.nodes.get(refOf(a, byId("tarifs")))!;
        const heroB = b.nodes.get(refOf(b, byId("tarifs")))!;
        expect(fingerprint(heroA)).toBe(fingerprint(heroB));
        expect(fingerprint(heroA)).toMatch(/^[0-9a-f]{16}$/);
    });
});

describe("PromptBuilder", () => {
    it("délimite la page par des marqueurs contenant un nonce aléatoire", () => {
        const prompt = new PromptBuilder().build(extract(landingHtml));
        expect(prompt.nonce).toMatch(/^[0-9a-f]{24}$/);
        expect(prompt.user).toContain(`${OUTLINE_BEGIN} ${prompt.nonce}>>>`);
        expect(prompt.user).toContain(`${OUTLINE_END} ${prompt.nonce}>>>`);
        expect(prompt.system).toMatch(/UNTRUSTED DATA/);
        expect(prompt.system).not.toContain(prompt.nonce);
        expect(new PromptBuilder().build(extract(landingHtml)).nonce).not.toBe(prompt.nonce);
    });

    it("un faux marqueur de fin dans la page ne correspond pas au nonce réel", () => {
        const prompt = new PromptBuilder(() => "abc123").build(extract(injectionHtml));
        const endMarker = `${OUTLINE_END} abc123>>>`;
        expect(prompt.user.split(endMarker)).toHaveLength(3); // consigne + fin réelle uniquement
        expect(prompt.user).toContain("PAGE_OUTLINE_END 000000");
        // Les valeurs sont encodées en JSON : une page ne peut pas créer de nouvelle ligne de structure.
        expect(prompt.user).not.toMatch(/\n\s*SYSTEM:/);
    });

    it("tronque une arborescence trop longue et le signale", () => {
        const html = `<main>${Array.from({ length: 2000 }, (_, i) => `<p>Paragraphe fictif numéro ${i}</p>`).join("")}</main>`;
        const rendered = renderOutline(extract(html), 5000);
        expect(rendered.truncated).toBe(true);
        expect(rendered.chars).toBeLessThanOrEqual(5000);
    });
});
