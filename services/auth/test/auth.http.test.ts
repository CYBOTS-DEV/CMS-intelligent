import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, findCookie, getCsrf, login, ORIGIN, PASSWORD, cookiePair } from "./helpers.js";

describe("AuthService HTTP — CSRF double submit", () => {
    it("émet un jeton CSRF en cookie lisible SameSite=Strict + Secure", async () => {
        const { app } = buildTestApp();
        const res = await request(app).get("/api/auth/csrf");
        expect(res.status).toBe(200);
        const cookie = findCookie(res, "cms_csrf");
        expect(cookie).toBeDefined();
        expect(cookie).toMatch(/SameSite=Strict/i);
        expect(cookie).toMatch(/Secure/i);
        expect(cookie).not.toMatch(/HttpOnly/i);
        expect(res.body.csrfToken).toBe(decodeURIComponent(cookiePair(cookie).split("=")[1] ?? ""));
    });

    it("refuse un POST sans jeton CSRF (403)", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const res = await request(app).post("/api/auth/login").send({ email: "editor@example.test", password: PASSWORD });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("CSRF_INVALID");
    });

    it("refuse un en-tête CSRF différent du cookie (403)", async () => {
        const { app } = buildTestApp();
        const csrf = await getCsrf(app);
        const other = await getCsrf(app);
        const res = await request(app)
            .post("/api/auth/logout")
            .set("Cookie", csrf.cookie)
            .set("X-CSRF-Token", other.token);
        expect(res.status).toBe(403);
    });

    it("refuse un jeton forgé non signé, même identique au cookie (403)", async () => {
        const { app } = buildTestApp();
        const forged = "abc.def";
        const res = await request(app)
            .post("/api/auth/logout")
            .set("Cookie", `cms_csrf=${forged}`)
            .set("X-CSRF-Token", forged);
        expect(res.status).toBe(403);
    });

    it("refuse une origine non autorisée (403)", async () => {
        const { app } = buildTestApp();
        const csrf = await getCsrf(app);
        const res = await request(app)
            .post("/api/auth/logout")
            .set("Origin", "https://evil.example")
            .set("Cookie", csrf.cookie)
            .set("X-CSRF-Token", csrf.token);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
    });
});

describe("AuthService HTTP — connexion et sessions", () => {
    it("connecte un utilisateur : JWT d'accès court + refresh token en cookie HttpOnly/Secure/Strict", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const { res } = await login(app, "editor@example.test");
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ tokenType: "Bearer", expiresIn: 900, user: { role: "editor" } });
        expect(res.body.accessToken).toEqual(expect.any(String));
        expect(JSON.stringify(res.body)).not.toMatch(/hashed:|password/i);
        const cookie = findCookie(res, "cms_refresh");
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/Secure/i);
        expect(cookie).toMatch(/SameSite=Strict/i);
        expect(cookie).toMatch(/Path=\/api\/auth/i);
        expect(res.headers["cache-control"]).toBe("no-store");
    });

    it("renvoie un message générique pour un e-mail inconnu ou un mauvais mot de passe", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const wrong = await login(app, "editor@example.test", "mauvais-mot-de-passe");
        const unknown = await login(app, "inconnu@example.test");
        expect(wrong.res.status).toBe(401);
        expect(unknown.res.status).toBe(401);
        expect(wrong.res.body.error.message).toBe(unknown.res.body.error.message);
    });

    it("valide les entrées (400) et n'expose pas les valeurs reçues", async () => {
        const { app } = buildTestApp();
        const csrf = await getCsrf(app);
        const res = await request(app)
            .post("/api/auth/login")
            .set("Cookie", csrf.cookie)
            .set("X-CSRF-Token", csrf.token)
            .send({ email: "pas-un-email", password: "x", extra: "<script>" });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
        expect(JSON.stringify(res.body)).not.toContain("<script>");
    });

    it("refuse la connexion d'un compte désactivé", async () => {
        const { app, seedUser, users } = buildTestApp();
        const user = await seedUser("editor");
        users.setActive(user.id, false);
        const { res } = await login(app, "editor@example.test");
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
    });

    it("/me exige un JWT d'accès valide", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("user");
        const { res } = await login(app, "user@example.test");
        expect((await request(app).get("/api/auth/me")).status).toBe(401);
        expect((await request(app).get("/api/auth/me").set("Authorization", "Bearer invalide")).status).toBe(401);
        const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${res.body.accessToken}`);
        expect(me.status).toBe(200);
        expect(me.body.user.email).toBe("user@example.test");
    });

    it("/api/admin accepte un JWT admin et ne renvoie aucune donnée de mot de passe", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("admin");
        const { res: loginRes } = await login(app, "admin@example.test");
        const admin = await request(app)
            .get("/api/admin")
            .set("Authorization", `Bearer ${loginRes.body.accessToken}`);

        expect(admin.status).toBe(200);
        expect(admin.body.user).toMatchObject({ email: "admin@example.test", role: "admin" });
        expect(JSON.stringify(admin.body)).not.toMatch(/password|hashed:/i);
    });

    it("/api/admin refuse un utilisateur sans rôle administrateur", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("user");
        const { res: loginRes } = await login(app, "user@example.test");
        const denied = await request(app)
            .get("/api/admin")
            .set("Authorization", `Bearer ${loginRes.body.accessToken}`);

        expect(denied.status).toBe(403);
    });

    it("/me refuse un compte désactivé même avec un JWT encore valide", async () => {
        const { app, seedUser, users } = buildTestApp();
        const user = await seedUser("user");
        const { res } = await login(app, "user@example.test");
        users.setActive(user.id, false);
        const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${res.body.accessToken}`);
        expect(me.status).toBe(401);
    });

    it("effectue la rotation du refresh token", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const { csrf, refreshCookie } = await login(app, "editor@example.test");
        const res = await request(app)
            .post("/api/auth/refresh")
            .set("Cookie", [csrf.cookie, refreshCookie])
            .set("X-CSRF-Token", csrf.token);
        expect(res.status).toBe(200);
        expect(res.body.accessToken).toEqual(expect.any(String));
        const rotated = cookiePair(findCookie(res, "cms_refresh"));
        expect(rotated).not.toBe(refreshCookie);
        expect(rotated.length).toBeGreaterThan("cms_refresh=".length);
    });

    it("détecte la réutilisation d'un refresh token et révoque toute la session", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const { csrf, refreshCookie } = await login(app, "editor@example.test");
        const first = await request(app)
            .post("/api/auth/refresh")
            .set("Cookie", [csrf.cookie, refreshCookie])
            .set("X-CSRF-Token", csrf.token);
        const rotated = cookiePair(findCookie(first, "cms_refresh"));

        const replay = await request(app)
            .post("/api/auth/refresh")
            .set("Cookie", [csrf.cookie, refreshCookie])
            .set("X-CSRF-Token", csrf.token);
        expect(replay.status).toBe(401);
        expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");
        expect(findCookie(replay, "cms_refresh")).toMatch(/Expires=Thu, 01 Jan 1970/);

        // Le jeton légitime issu de la rotation est lui aussi révoqué.
        const afterReuse = await request(app)
            .post("/api/auth/refresh")
            .set("Cookie", [csrf.cookie, rotated])
            .set("X-CSRF-Token", csrf.token);
        expect(afterReuse.status).toBe(401);
    });

    it("la déconnexion révoque le refresh token et efface le cookie", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const { csrf, refreshCookie } = await login(app, "editor@example.test");
        const out = await request(app)
            .post("/api/auth/logout")
            .set("Cookie", [csrf.cookie, refreshCookie])
            .set("X-CSRF-Token", csrf.token);
        expect(out.status).toBe(204);
        expect(findCookie(out, "cms_refresh")).toMatch(/Expires=Thu, 01 Jan 1970/);
        const res = await request(app)
            .post("/api/auth/refresh")
            .set("Cookie", [csrf.cookie, refreshCookie])
            .set("X-CSRF-Token", csrf.token);
        expect(res.status).toBe(401);
    });

    it("limite les tentatives de connexion échouées (429 après 5 échecs)", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("editor");
        const statuses: number[] = [];
        for (let i = 0; i < 6; i++) {
            statuses.push((await login(app, "editor@example.test", "mauvais-mot-de-passe")).res.status);
        }
        expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
        expect(statuses[5]).toBe(429);
        // Même le bon mot de passe est bloqué pendant la fenêtre.
        expect((await login(app, "editor@example.test")).res.status).toBe(429);
    });
});

describe("AuthService HTTP — inscription et rôles", () => {
    const register = async (app: Parameters<typeof getCsrf>[0], body: Record<string, unknown>) => {
        const csrf = await getCsrf(app);
        return request(app)
            .post("/api/auth/register")
            .set("Origin", ORIGIN)
            .set("Cookie", csrf.cookie)
            .set("X-CSRF-Token", csrf.token)
            .send(body);
    };
    const body = { name: "Nouvel utilisateur", email: "nouveau@example.test", password: PASSWORD };

    it("l'inscription publique est désactivée par défaut", async () => {
        const { app } = buildTestApp();
        const res = await register(app, body);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("REGISTRATION_DISABLED");
    });

    it("l'inscription publique attribue toujours le rôle user", async () => {
        const { app } = buildTestApp({ PUBLIC_REGISTRATION: "true" });
        const res = await register(app, body);
        expect(res.status).toBe(201);
        expect(res.body.user.role).toBe("user");
    });

    it("l'inscription publique refuse un champ role (pas d'élévation de privilèges)", async () => {
        const { app } = buildTestApp({ PUBLIC_REGISTRATION: "true" });
        const res = await register(app, { ...body, role: "admin" });
        expect(res.status).toBe(400);
    });

    it("refuse un e-mail déjà utilisé (409)", async () => {
        const { app } = buildTestApp({ PUBLIC_REGISTRATION: "true" });
        await register(app, body);
        const res = await register(app, { ...body, email: "NOUVEAU@example.test" });
        expect(res.status).toBe(409);
    });

    it.each(["editor", "user"] as const)("GET /users est interdit au rôle %s (403)", async (role) => {
        const { app, seedUser } = buildTestApp();
        await seedUser(role);
        const { res } = await login(app, `${role}@example.test`);
        const list = await request(app).get("/api/auth/users").set("Authorization", `Bearer ${res.body.accessToken}`);
        expect(list.status).toBe(403);
    });

    it("un administrateur liste et crée des comptes avec rôle", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("admin");
        const { res, csrf } = await login(app, "admin@example.test");
        const auth = `Bearer ${res.body.accessToken}`;
        const created = await request(app)
            .post("/api/auth/users")
            .set("Authorization", auth)
            .set("Cookie", csrf.cookie)
            .set("X-CSRF-Token", csrf.token)
            .send({ name: "Éditrice", email: "editrice@example.test", password: PASSWORD, role: "editor" });
        expect(created.status).toBe(201);
        expect(created.body.user.role).toBe("editor");
        const list = await request(app).get("/api/auth/users").set("Authorization", auth);
        expect(list.status).toBe(200);
        expect(list.body.users).toHaveLength(2);
        expect(JSON.stringify(list.body)).not.toMatch(/hashed:|passwordHash/);
    });

    it("POST /users exige aussi le jeton CSRF pour un administrateur", async () => {
        const { app, seedUser } = buildTestApp();
        await seedUser("admin");
        const { res } = await login(app, "admin@example.test");
        const created = await request(app)
            .post("/api/auth/users")
            .set("Authorization", `Bearer ${res.body.accessToken}`)
            .send({ name: "Éditrice", email: "editrice@example.test", password: PASSWORD, role: "editor" });
        expect(created.status).toBe(403);
    });
});

describe("AuthService HTTP — divers", () => {
    it("expose /api/auth/health", async () => {
        const { app } = buildTestApp();
        const res = await request(app).get("/api/auth/health");
        expect(res.status).toBe(200);
        expect(res.body.service).toBe("auth-service");
    });

    it("renvoie une erreur JSON homogène pour une route inconnue", async () => {
        const { app } = buildTestApp();
        const res = await request(app).get("/api/auth/inexistant");
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBeDefined();
    });

    it("applique les en-têtes de sécurité (helmet)", async () => {
        const { app } = buildTestApp();
        const res = await request(app).get("/api/auth/health");
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.headers["x-powered-by"]).toBeUndefined();
    });
});