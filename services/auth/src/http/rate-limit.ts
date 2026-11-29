import type { RequestHandler } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";

const handler: RequestHandler = (_req, res) => {
    res.status(429).json({
        error: { code: "TOO_MANY_REQUESTS", message: "Trop de tentatives. Réessayez plus tard." },
    });
};

// ipKeyGenerator est appelé directement dans chaque keyGenerator : express-rate-limit
// vérifie sa présence (regroupement des IPv6 par sous-réseau, contre le contournement).
/**
 * Limiteurs des points sensibles. Stockage en mémoire : adapté à une instance unique ;
 * prévoir un store partagé (ex. Redis) en cas de mise à l'échelle horizontale.
 */
export const createRateLimiters = () => ({
    /** Connexion : 5 échecs par couple IP + e-mail sur 15 min (les succès ne comptent pas). */
    loginPerAccount: rateLimit({
        windowMs: 15 * 60_000,
        limit: 5,
        skipSuccessfulRequests: true,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (req) => {
            const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
            return `${ipKeyGenerator(req.ip ?? "unknown")}|${email}`;
        },
        handler,
    }),
    /** Connexion : plafond global par IP (attaque sur plusieurs comptes). */
    loginPerIp: rateLimit({
        windowMs: 15 * 60_000,
        limit: 30,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
        handler,
    }),
    register: rateLimit({
        windowMs: 60 * 60_000,
        limit: 5,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
        handler,
    }),
    refresh: rateLimit({
        windowMs: 15 * 60_000,
        limit: 60,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
        handler,
    }),
});

export type RateLimiters = ReturnType<typeof createRateLimiters>;
