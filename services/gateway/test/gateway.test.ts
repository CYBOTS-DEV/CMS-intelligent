import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { silentLogger } from "@cms-intelligent/shared";
import { createGateway } from "../src/app.js";
import { buildRoutes, type RouteTimeouts } from "../src/routes.js";

const ORIGIN = "http://localhost:5173";
let upstream: Server;
let upstreamUrl: string;

beforeAll(async () => {
    // Faux microservice : renvoie ce qu'il reçoit pour vérifier le relais.
    const app = express();
    app.get("/api/auth/health", (_req, res) => res.json({ status: "ok" }));
    app.get("/api/content/health", (_req, res) => res.status(503).json({ status: "degraded" }));
    // Réponse lente : sert à vérifier le délai de relais propre à chaque service.
    app.get(["/api/ai/slow", "/api/content/slow"], (_req, res) => {
        setTimeout(() => res.json({ slow: true }), 300);
    });
    app.all("/{*path}", express.json(), (req, res) => {
        res.cookie("cms_refresh", "valeur", { httpOnly: true });
        res.json({
            method: req.method,
            path: req.originalUrl,
            body: req.body ?? null,
            cookie: req.get("cookie") ?? null,
            csrf: req.get("x-csrf-token") ?? null,
            forwardedFor: req.get("x-forwarded-for") ?? null,
            requestId: req.get("x-request-id") ?? null,
        });
    });
    await new Promise<void>((resolve) => {
        upstream = app.listen(0, "127.0.0.1", () => resolve());
    });
    upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => upstream.close(() => resolve())));

const gateway = (overrides: Partial<{ max: number; aiParser: string; timeouts: RouteTimeouts }> = {}) =>
    createGateway({
        routes: buildRoutes(
            { auth: upstreamUrl, aiParser: overrides.aiParser ?? "http://127.0.0.1:9", content: upstreamUrl },
            overrides.timeouts,
        ),
        allowedOrigins: [ORIGIN],
        trustProxy: 0,
        rateLimit: { windowMs: 60_000, max: overrides.max ?? 1000 },
        logger: silentLogger,
    });

describe("API Gateway", () => {
    it("relaie vers AuthService en conservant chemin, corps, cookies et en-têtes", async () => {
        const res = await request(gateway())
            .post("/api/auth/login?x=1")
            .set("Cookie", "cms_csrf=abc")
            .set("X-CSRF-Token", "abc")
            .send({ email: "a@example.test" });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            method: "POST",
            path: "/api/auth/login?x=1",
            body: { email: "a@example.test" },
            cookie: "cms_csrf=abc",
            csrf: "abc",
        });
        expect(res.body.forwardedFor).toBeTruthy();
        expect(res.body.requestId).toBe(res.headers["x-request-id"]);
        expect(res.headers["set-cookie"]?.[0]).toMatch(/^cms_refresh=/);
    });

    it("relaie /api/admin vers AuthService sans modifier le chemin", async () => {
        const res = await request(gateway()).get("/api/admin");
        expect(res.status).toBe(200);
        expect(res.body.path).toBe("/api/admin");
    });

    it("ne relaie pas un préfixe voisin (ex. /api/authx)", async () => {
        const res = await request(gateway()).get("/api/authx/login");
        expect(res.status).toBe(404);
    });

    it("renvoie 502 en JSON si le service est injoignable", async () => {
        const res = await request(gateway()).get("/api/ai/status");
        expect(res.status).toBe(502);
        expect(res.body.error.code).toBe("BAD_GATEWAY");
    });

    it("applique un délai de relais propre à chaque service (plus long pour l'analyse IA)", async () => {
        const app = gateway({ aiParser: upstreamUrl, timeouts: { defaultMs: 100, aiParserMs: 2000 } });
        const slowContent = await request(app).get("/api/content/slow");
        expect(slowContent.status).toBe(502);
        const slowAi = await request(app).get("/api/ai/slow");
        expect(slowAi.status).toBe(200);
        expect(slowAi.body).toEqual({ slow: true });
    });

    it("agrège la santé des services", async () => {
        const res = await request(gateway()).get("/api/health");
        expect(res.status).toBe(503);
        expect(res.body.services).toEqual({
            "auth-service": "up",
            "ai-parser-service": "down",
            "content-service": "degraded",
        });
    });

    it("autorise CORS avec credentials pour l'origine du front uniquement", async () => {
        const ok = await request(gateway()).options("/api/auth/login").set("Origin", ORIGIN).set("Access-Control-Request-Method", "POST");
        expect(ok.headers["access-control-allow-origin"]).toBe(ORIGIN);
        expect(ok.headers["access-control-allow-credentials"]).toBe("true");
        const ko = await request(gateway()).options("/api/auth/login").set("Origin", "https://evil.example").set("Access-Control-Request-Method", "POST");
        expect(ko.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("autorise les lectures publiques cross-origin avec une clé API, sans credentials", async () => {
        const origin = "https://consumer.example";
        const response = await request(gateway())
            .options("/api/content/public/v1/contents")
            .set("Origin", origin)
            .set("Access-Control-Request-Method", "GET")
            .set("Access-Control-Request-Headers", "x-api-key");
        expect(response.status).toBe(204);
        expect(response.headers["access-control-allow-origin"]).toBe(origin);
        expect(response.headers["access-control-allow-methods"]).toBe("GET, OPTIONS");
        expect(response.headers["access-control-allow-headers"]).toBe("Accept, X-API-Key");
        expect(response.headers["access-control-allow-credentials"]).toBeUndefined();

        const denied = await request(gateway())
            .options("/api/content/public/v1/contents")
            .set("Origin", origin)
            .set("Access-Control-Request-Method", "DELETE");
        expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("applique les en-têtes de sécurité et une limitation globale du débit", async () => {
        const app = gateway({ max: 2 });
        const first = await request(app).get("/api/auth/health");
        expect(first.headers["x-content-type-options"]).toBe("nosniff");
        await request(app).get("/api/auth/health");
        const limited = await request(app).get("/api/auth/health");
        expect(limited.status).toBe(429);
        expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    });
});