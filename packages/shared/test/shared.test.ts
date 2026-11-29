import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
    AccessTokenService,
    CsrfProtection,
    errorHandler,
    parseEnv,
    redact,
    requireAuth,
    requireRole,
    secretSchema,
    silentLogger,
} from "../src/index.js";

const tokens = new AccessTokenService({ secret: "k".repeat(40), issuer: "iss", audience: "aud", ttlSeconds: 60 });

describe("AccessTokenService", () => {
    it("signe et vérifie un jeton d'accès", () => {
        expect(tokens.verify(tokens.sign({ id: "u1", role: "editor" }))).toEqual({ id: "u1", role: "editor" });
    });

    it("refuse un jeton signé avec un autre secret, un autre algorithme ou un autre type", () => {
        const other = new AccessTokenService({ secret: "z".repeat(40), issuer: "iss", audience: "aud", ttlSeconds: 60 });
        expect(() => tokens.verify(other.sign({ id: "u1", role: "admin" }))).toThrow();
        const none = jwt.sign({ role: "admin", typ: "access" }, "", { algorithm: "none", subject: "u1", issuer: "iss", audience: "aud" });
        expect(() => tokens.verify(none)).toThrow();
        const refreshLike = jwt.sign({ role: "admin", typ: "refresh" }, "k".repeat(40), { subject: "u1", issuer: "iss", audience: "aud" });
        expect(() => tokens.verify(refreshLike)).toThrow();
    });

    it("refuse un jeton expiré", () => {
        const expired = jwt.sign({ role: "user", typ: "access", exp: Math.floor(Date.now() / 1000) - 10 }, "k".repeat(40), {
            subject: "u1",
            issuer: "iss",
            audience: "aud",
        });
        expect(() => tokens.verify(expired)).toThrow();
    });
});

describe("requireAuth / requireRole", () => {
    const app = express();
    app.get("/admin", requireAuth(tokens), requireRole("admin"), (_req, res) => res.json({ ok: true }));
    app.use(errorHandler(silentLogger));

    it("401 sans jeton, 403 avec un rôle insuffisant, 200 pour admin", async () => {
        expect((await request(app).get("/admin")).status).toBe(401);
        const editor = tokens.sign({ id: "u1", role: "editor" });
        expect((await request(app).get("/admin").set("Authorization", `Bearer ${editor}`)).status).toBe(403);
        const admin = tokens.sign({ id: "u2", role: "admin" });
        expect((await request(app).get("/admin").set("Authorization", `Bearer ${admin}`)).status).toBe(200);
    });
});

describe("CsrfProtection", () => {
    const csrf = new CsrfProtection({ secret: "c".repeat(40), allowedOrigins: ["http://localhost:5173"] });

    it("valide uniquement un jeton signé identique dans le cookie et l'en-tête", () => {
        const token = csrf.generate();
        expect(csrf.isValid(token, token)).toBe(true);
        expect(csrf.isValid(token, csrf.generate())).toBe(false);
        expect(csrf.isValid("a.b", "a.b")).toBe(false);
        expect(csrf.isValid(undefined, token)).toBe(false);
    });

    it("laisse passer GET mais protège POST", async () => {
        const app = express();
        app.use(cookieParser());
        app.use(csrf.middleware());
        app.all("/x", (_req, res) => res.json({ ok: true }));
        app.use(errorHandler(silentLogger));
        expect((await request(app).get("/x")).status).toBe(200);
        expect((await request(app).post("/x")).status).toBe(403);
        const token = csrf.generate();
        const ok = await request(app).post("/x").set("Cookie", `cms_csrf=${token}`).set("X-CSRF-Token", token);
        expect(ok.status).toBe(200);
    });
});

describe("Configuration et logs", () => {
    it("refuse un secret trop court ou resté à la valeur d'exemple, sans afficher la valeur", () => {
        const schema = z.object({ JWT_ACCESS_SECRET: secretSchema });
        expect(() => parseEnv(schema, { JWT_ACCESS_SECRET: "court" })).toThrow(/JWT_ACCESS_SECRET/);
        const placeholder = "remplacer-par-un-secret-aleatoire-de-32-caracteres-minimum";
        try {
            parseEnv(schema, { JWT_ACCESS_SECRET: placeholder });
            expect.unreachable();
        } catch (error) {
            expect(String(error)).not.toContain(placeholder);
        }
    });

    it("masque les clés sensibles dans les logs", () => {
        expect(redact({ password: "x", nested: { refreshToken: "y", id: 1 } })).toEqual({
            password: "[REDACTED]",
            nested: { refreshToken: "[REDACTED]", id: 1 },
        });
    });

    it("renvoie une erreur 400 homogène pour une ZodError", async () => {
        const app = express();
        app.use(express.json());
        app.post("/v", (req) => {
            z.strictObject({ a: z.string() }).parse(req.body);
        });
        app.use(errorHandler(silentLogger));
        const res = await request(app).post("/v").send({ a: 1 });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatchObject({ code: "VALIDATION_ERROR", details: { a: expect.any(Array) } });
    });

    it("distingue un corps trop volumineux (413 PAYLOAD_TOO_LARGE) d'un JSON mal formé (400 BAD_REQUEST)", async () => {
        const app = express();
        app.use(express.json({ limit: "1kb" }));
        app.post("/v", (_req, res) => {
            res.json({ ok: true });
        });
        app.use(errorHandler(silentLogger));
        const tooLarge = await request(app).post("/v").send({ a: "x".repeat(2000) });
        expect(tooLarge.status).toBe(413);
        expect(tooLarge.body.error.code).toBe("PAYLOAD_TOO_LARGE");
        const malformed = await request(app).post("/v").set("Content-Type", "application/json").send("{mal formé");
        expect(malformed.status).toBe(400);
        expect(malformed.body.error.code).toBe("BAD_REQUEST");
    });
});