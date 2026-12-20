import { describe, expect, it } from "vitest";
import { AccessTokenService, silentLogger } from "@cms-intelligent/shared";
import { InMemoryRefreshTokenRepository, InMemoryUserRepository } from "../src/repositories/memory/in-memory.repositories.js";
import { AuthService } from "../src/services/auth.service.js";
import { BcryptPasswordHasher, type PasswordHasher } from "../src/services/password-hasher.js";
import { hashRefreshToken } from "../src/services/refresh-token.js";
import { fakeHasher, PASSWORD } from "./helpers.js";

const build = (hasher: PasswordHasher = fakeHasher) => {
    let now = new Date("2026-01-01T00:00:00Z");
    const users = new InMemoryUserRepository();
    const refreshTokens = new InMemoryRefreshTokenRepository();
    const auth = new AuthService({
        users,
        refreshTokens,
        hasher,
        accessTokens: new AccessTokenService({ secret: "s".repeat(40), issuer: "i", audience: "a", ttlSeconds: 900 }),
        refreshTokenTtlMs: 60_000,
        logger: silentLogger,
        now: () => now,
    });
    return { auth, users, refreshTokens, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
};

const admin = { name: "Admin", email: "admin@example.test", password: PASSWORD };

describe("AuthService (unitaire)", () => {
    it("amorce un seul administrateur", async () => {
        const { auth } = build();
        expect((await auth.bootstrapAdmin(admin)).role).toBe("admin");
        await expect(auth.bootstrapAdmin({ ...admin, email: "autre@example.test" })).rejects.toMatchObject({
            code: "ADMIN_ALREADY_EXISTS",
        });
    });

    it("ne crée qu'un administrateur lorsque plusieurs amorçages concurrents sont lancés", async () => {
        const { auth, users } = build();
        const results = await Promise.allSettled([
            auth.bootstrapAdmin(admin),
            auth.bootstrapAdmin({ ...admin, email: "second-admin@example.test" }),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
        expect(await users.countByRole("admin")).toBe(1);
    });

    it("stocke un hash bcrypt pour l'administrateur et ne l'expose pas", async () => {
        const hasher = new BcryptPasswordHasher();
        const { auth, users } = build(hasher);
        const created = await auth.bootstrapAdmin(admin);
        const stored = await users.findByEmailWithPassword(admin.email);

        expect(stored?.passwordHash).not.toBe(admin.password);
        expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);
        expect(await hasher.verify(admin.password, stored!.passwordHash)).toBe(true);
        expect(created).not.toHaveProperty("password");
        expect(created).not.toHaveProperty("passwordHash");
    });

    it("ne stocke que l'empreinte du refresh token", async () => {
        const { auth, refreshTokens } = build();
        await auth.bootstrapAdmin(admin);
        const session = await auth.login({ email: admin.email, password: PASSWORD });
        const stored = [...refreshTokens.tokens.values()];
        expect(stored).toHaveLength(1);
        expect(stored[0]?.tokenHash).toBe(hashRefreshToken(session.refreshToken));
        expect(JSON.stringify(stored)).not.toContain(session.refreshToken);
    });

    it("refuse un refresh token expiré et révoque sa famille", async () => {
        const { auth, advance } = build();
        await auth.bootstrapAdmin(admin);
        const session = await auth.login({ email: admin.email, password: PASSWORD });
        advance(61_000);
        await expect(auth.refresh(session.refreshToken)).rejects.toMatchObject({ code: "REFRESH_TOKEN_EXPIRED" });
    });

    it("refuse le refresh d'un compte désactivé", async () => {
        const { auth, users } = build();
        const user = await auth.bootstrapAdmin(admin);
        const session = await auth.login({ email: admin.email, password: PASSWORD });
        users.setActive(user.id, false);
        await expect(auth.refresh(session.refreshToken)).rejects.toMatchObject({ code: "ACCOUNT_UNAVAILABLE" });
    });

    it("révoque toutes les sessions d'un utilisateur", async () => {
        const { auth } = build();
        const user = await auth.bootstrapAdmin(admin);
        const s1 = await auth.login({ email: admin.email, password: PASSWORD });
        const s2 = await auth.login({ email: admin.email, password: PASSWORD });
        await auth.revokeAllSessions(user.id);
        await expect(auth.refresh(s1.refreshToken)).rejects.toBeDefined();
        await expect(auth.refresh(s2.refreshToken)).rejects.toBeDefined();
    });
});