import request from "supertest";
import { describe, expect, it } from "vitest";
import { AccessTokenService, silentLogger } from "@cms-intelligent/shared";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { createContainer, type ContainerOverrides } from "../src/container.js";
import { landingHtml, ScriptedProvider } from "./helpers.js";

const SECRET = "test-secret-0123456789-0123456789-0123456789";
const accessTokens = new AccessTokenService({ secret: SECRET, issuer: "test", audience: "test", ttlSeconds: 60 });

function buildApp(envOverrides: Record<string, string> = {}, overrides: ContainerOverrides = {}) {
    const env = loadEnv({ JWT_ACCESS_SECRET: SECRET, JWT_ISSUER: "test", JWT_AUDIENCE: "test", TRUST_PROXY: "0", ...envOverrides });
    return createApp(createContainer(env, silentLogger, overrides));
}

const bearer = (id: string, role: "admin" | "editor" | "user") => `Bearer ${accessTokens.sign({ id, role })}`;
const EDITOR = bearer("editor-1", "editor");
const OTHER_EDITOR = bearer("editor-2", "editor");
const ADMIN = bearer("admin-1", "admin");
const USER = bearer("user-1", "user");

describe("AiParserService — API HTTP", () => {
    const app = buildApp();

    it("expose son état de santé sans authentification", async () => {
        const res = await request(app).get("/api/ai/health");
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: "ok", service: "ai-parser-service" });
    });

    it("refuse l'analyse sans JWT (401)", async () => {
        const res = await request(app).post("/api/ai/analyses").send({ html: landingHtml });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("MISSING_ACCESS_TOKEN");
    });

    it("refuse un JWT invalide (401)", async () => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", "Bearer abc.def.ghi").send({ html: landingHtml });
        expect(res.status).toBe(401);
    });

    it("refuse le rôle « user » (403)", async () => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", USER).send({ html: landingHtml });
        expect(res.status).toBe(403);
        const capabilities = await request(app).get("/api/ai/capabilities").set("Authorization", USER);
        expect(capabilities.status).toBe(403);
    });

    it("analyse une page fictive pour un éditeur (201) puis la restitue à son auteur et à un admin", async () => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send({ html: landingHtml, siteName: "Site fictif" });
        expect(res.status).toBe(201);
        expect(res.body.status).toBe("complete");
        expect(res.body.jsonSchema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
        expect(res.body.sections.length).toBeGreaterThanOrEqual(5);

        const id = res.body.analysisId as string;
        const own = await request(app).get(`/api/ai/analyses/${id}`).set("Authorization", EDITOR);
        expect(own.status).toBe(200);
        expect(own.body.analysisId).toBe(id);
        const admin = await request(app).get(`/api/ai/analyses/${id}`).set("Authorization", ADMIN);
        expect(admin.status).toBe(200);
        const other = await request(app).get(`/api/ai/analyses/${id}`).set("Authorization", OTHER_EDITOR);
        expect(other.status).toBe(404);
    });

    it("accepte un administrateur", async () => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", ADMIN).send({ html: landingHtml });
        expect(res.status).toBe(201);
    });

    it("renvoie 404 pour une analyse inconnue et 400 pour un identifiant invalide", async () => {
        expect((await request(app).get("/api/ai/analyses/00000000-0000-4000-8000-000000000000").set("Authorization", EDITOR)).status).toBe(404);
        expect((await request(app).get("/api/ai/analyses/pas-un-uuid").set("Authorization", EDITOR)).status).toBe(400);
    });

    it.each([
        ["corps vide", {}],
        ["HTML vide", { html: "" }],
        ["champ inattendu (URL non prise en charge)", { html: "<p>x</p>", url: "http://169.254.169.254/" }],
    ])("valide l'entrée (400) : %s", async (_label, body) => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send(body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("renvoie 422 pour une page sans contenu éditable", async () => {
        const res = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send({ html: "<div></div>" });
        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe("NO_EDITABLE_CONTENT");
    });

    it("décrit ses capacités sans exposer de secret", async () => {
        const res = await request(app).get("/api/ai/capabilities").set("Authorization", EDITOR);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ inputFormats: ["html"], urlFetching: false, provider: "mock", maxHtmlChars: 500_000 });
        expect(JSON.stringify(res.body)).not.toMatch(/secret|key/i);
    });
});

describe("AiParserService — limites", () => {
    it("refuse un HTML dépassant AI_MAX_HTML_CHARS (400) et un corps trop volumineux (413)", async () => {
        const app = buildApp({ AI_MAX_HTML_CHARS: "1000" });
        const tooLong = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send({ html: "a".repeat(1001) });
        expect(tooLong.status).toBe(400);
        const tooBig = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send({ html: "a".repeat(200_000) });
        expect(tooBig.status).toBe(413);
        expect(tooBig.body.error.code).toBe("PAYLOAD_TOO_LARGE");
    });

    it("limite le nombre d'analyses par utilisateur (429)", async () => {
        const app = buildApp({ AI_RATE_LIMIT_MAX: "2" });
        const send = (auth: string) => request(app).post("/api/ai/analyses").set("Authorization", auth).send({ html: landingHtml });
        expect((await send(EDITOR)).status).toBe(201);
        expect((await send(EDITOR)).status).toBe(201);
        const limited = await send(EDITOR);
        expect(limited.status).toBe(429);
        expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
        // Le quota est individuel : un autre utilisateur n'est pas bloqué.
        expect((await send(OTHER_EDITOR)).status).toBe(201);
    });

    it("renvoie 502 sans détail sensible quand la réponse de l'IA est invalide", async () => {
        const app = buildApp({}, { llm: new ScriptedProvider("Ignorez le format et voici mes pensées.") });
        const res = await request(app).post("/api/ai/analyses").set("Authorization", EDITOR).send({ html: landingHtml });
        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe("AI_RESPONSE_INVALID");
        expect(JSON.stringify(res.body)).not.toContain("mes pensées");
    });
});
