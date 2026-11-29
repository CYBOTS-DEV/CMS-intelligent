import request from "supertest";
import { describe, expect, it } from "vitest";
import { AccessTokenService, silentLogger } from "@cms-intelligent/shared";
import { createApp } from "../src/app.js";

const accessTokens = new AccessTokenService({
    secret: "test-secret-0123456789-0123456789-0123456789",
    issuer: "test",
    audience: "test",
    ttlSeconds: 60,
});
const app = createApp({ accessTokens, logger: silentLogger, trustProxy: 0 });

describe("ContentService (squelette)", () => {
    it("expose son état de santé", async () => {
        const res = await request(app).get("/api/content/health");
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ status: "ok", service: "content-service" });
    });

    it("refuse /status sans JWT d'accès", async () => {
        const res = await request(app).get("/api/content/status");
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("MISSING_ACCESS_TOKEN");
    });

    it("accepte /status avec un JWT émis par AuthService et signale l'absence d'implémentation", async () => {
        const token = accessTokens.sign({ id: "u1", role: "editor" });
        const res = await request(app).get("/api/content/status").set("Authorization", `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(res.body.implemented).toBe(false);
    });
});