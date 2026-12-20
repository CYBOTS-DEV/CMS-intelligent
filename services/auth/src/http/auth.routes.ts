import { Router, type Request } from "express";
import {
    type AccessTokenService,
    type CsrfProtection,
    ForbiddenError,
    requireAuth,
    requireRole,
} from "@cms-intelligent/shared";
import { createUserSchema, loginSchema, registerSchema } from "../domain/auth.schemas.js";
import type { AuthService, ClientMeta, Session } from "../services/auth.service.js";
import { requireActiveUser } from "./active-user.middleware.js";
import { clearRefreshCookie, REFRESH_COOKIE, setRefreshCookie } from "./cookies.js";
import type { RateLimiters } from "./rate-limit.js";

export interface AuthRouterDeps {
    auth: AuthService;
    accessTokens: AccessTokenService;
    csrf: CsrfProtection;
    limiters: RateLimiters;
    publicRegistration: boolean;
}

const clientMeta = (req: Request): ClientMeta => ({
    ...(req.ip ? { ip: req.ip } : {}),
    ...(req.get("user-agent") ? { userAgent: req.get("user-agent") as string } : {}),
});

const readRefreshCookie = (req: Request): string | undefined => {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
    return typeof value === "string" ? value : undefined;
};

/** Réponse de session : JWT d'accès dans le corps, refresh token uniquement en cookie. */
const sessionBody = (session: Session) => ({
    accessToken: session.accessToken,
    tokenType: "Bearer",
    expiresIn: session.accessTokenExpiresIn,
    user: session.user,
});

/** Routes montées sous /api/auth (via l'API Gateway). */
export function createAuthRouter({ auth, accessTokens, csrf, limiters, publicRegistration }: AuthRouterDeps): Router {
    const router = Router();
    const authenticated = [requireAuth(accessTokens), requireActiveUser(auth)];

    // Toutes les méthodes non sûres exigent le jeton CSRF (double submit).
    router.use(csrf.middleware());

    router.get("/csrf", (_req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ csrfToken: csrf.issue(res) });
    });

    router.post("/register", limiters.register, async (req, res) => {
        if (!publicRegistration) {
            throw new ForbiddenError("L'inscription publique est désactivée.", "REGISTRATION_DISABLED");
        }
        const input = registerSchema.parse(req.body);
        const user = await auth.register(input);
        res.status(201).json({ user });
    });

    router.post("/login", limiters.loginPerIp, limiters.loginPerAccount, async (req, res) => {
        const input = loginSchema.parse(req.body);
        const session = await auth.login(input, clientMeta(req));
        setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
        res.set("Cache-Control", "no-store");
        res.json(sessionBody(session));
    });

    router.post("/refresh", limiters.refresh, async (req, res) => {
        try {
            const session = await auth.refresh(readRefreshCookie(req), clientMeta(req));
            setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
            res.set("Cache-Control", "no-store");
            res.json(sessionBody(session));
        } catch (error) {
            clearRefreshCookie(res);
            throw error;
        }
    });

    router.post("/logout", async (req, res) => {
        await auth.logout(readRefreshCookie(req));
        clearRefreshCookie(res);
        res.status(204).end();
    });

    router.get("/me", ...authenticated, async (req, res) => {
        const user = await auth.getActiveUser(req.user!.id);
        res.json({ user });
    });

    // Administration des comptes (rôle admin uniquement).
    router.get("/users", ...authenticated, requireRole("admin"), async (_req, res) => {
        res.json({ users: await auth.listUsers() });
    });

    router.post("/users", ...authenticated, requireRole("admin"), async (req, res) => {
        const input = createUserSchema.parse(req.body);
        const user = await auth.createUser(input);
        res.status(201).json({ user });
    });

    return router;
}

/** Route de confirmation d'accès réservée aux administrateurs, montée sous /api/admin. */
export function createAdminRouter({ auth, accessTokens }: Pick<AuthRouterDeps, "auth" | "accessTokens">): Router {
    const router = Router();
    router.get(
        "/",
        requireAuth(accessTokens),
        requireActiveUser(auth),
        requireRole("admin"),
        async (req, res) => {
            res.json({ user: await auth.getActiveUser(req.user!.id) });
        },
    );
    return router;
}