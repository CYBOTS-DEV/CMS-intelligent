import type { Express } from "express";
import request from "supertest";
import { silentLogger } from "@cms-intelligent/shared";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { createContainer } from "../src/container.js";
import type { Role } from "../src/domain/user.js";
import { InMemoryRefreshTokenRepository, InMemoryUserRepository } from "../src/repositories/memory/in-memory.repositories.js";
import type { PasswordHasher } from "../src/services/password-hasher.js";

export const ORIGIN = "http://localhost:5173";
export const PASSWORD = "Mot-de-passe-de-test-42";

/** Hachage rapide et déterministe, réservé aux tests. */
export const fakeHasher: PasswordHasher = {
    hash: async (plain) => `hashed:${plain}`,
    verify: async (plain, hash) => hash === `hashed:${plain}`,
};

export const testEnv = (overrides: Record<string, string> = {}) =>
    loadEnv({
        MONGODB_URI: "mongodb://127.0.0.1:27017/unused",
        JWT_ACCESS_SECRET: "a".repeat(20) + "-jwt-secret-for-tests-only",
        CSRF_SECRET: "b".repeat(20) + "-csrf-secret-for-tests-only",
        ALLOWED_ORIGINS: ORIGIN,
        TRUST_PROXY: "0",
        ...overrides,
    });

export function buildTestApp(envOverrides: Record<string, string> = {}) {
    const env = testEnv(envOverrides);
    const users = new InMemoryUserRepository();
    const refreshTokens = new InMemoryRefreshTokenRepository();
    const container = createContainer(env, { users, refreshTokens, hasher: fakeHasher, logger: silentLogger });
    const app = createApp({
        auth: container.auth,
        accessTokens: container.accessTokens,
        csrf: container.csrf,
        logger: silentLogger,
        publicRegistration: env.PUBLIC_REGISTRATION,
        trustProxy: env.TRUST_PROXY,
    });
    const seedUser = async (role: Role, email = `${role}@example.test`) =>
        role === "admin"
            ? container.auth.bootstrapAdmin({ name: "Admin Test", email, password: PASSWORD })
            : container.auth.createUser({ name: `${role} test`, email, password: PASSWORD, role });
    return { app, users, refreshTokens, container, seedUser };
}

export const setCookies = (res: request.Response): string[] => {
    const raw = res.headers["set-cookie"] as unknown;
    return Array.isArray(raw) ? (raw as string[]) : typeof raw === "string" ? [raw] : [];
};

export const findCookie = (res: request.Response, name: string): string | undefined =>
    setCookies(res).find((c) => c.startsWith(`${name}=`));

/** Valeur `nom=valeur` d'un Set-Cookie, à renvoyer dans l'en-tête Cookie. */
export const cookiePair = (setCookie: string | undefined): string => (setCookie ?? "").split(";")[0] ?? "";

/** Obtient un jeton CSRF (cookie + valeur pour l'en-tête). */
export async function getCsrf(app: Express): Promise<{ token: string; cookie: string }> {
    const res = await request(app).get("/api/auth/csrf");
    return { token: res.body.csrfToken as string, cookie: cookiePair(findCookie(res, "cms_csrf")) };
}

export async function login(app: Express, email: string, password = PASSWORD) {
    const csrf = await getCsrf(app);
    const res = await request(app)
        .post("/api/auth/login")
        .set("Origin", ORIGIN)
        .set("Cookie", csrf.cookie)
        .set("X-CSRF-Token", csrf.token)
        .send({ email, password });
    return { res, csrf, refreshCookie: cookiePair(findCookie(res, "cms_refresh")) };
}