import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "@cms-intelligent/shared";

/**
 * Limite le nombre d'analyses par utilisateur (une analyse peut coûter un appel LLM payant).
 * Stockage en mémoire : adapté à une instance unique (prévoir un store partagé en cas de mise à l'échelle).
 */
export const createAnalysisRateLimiter = (options: { windowMinutes: number; max: number }) =>
    rateLimit({
        windowMs: options.windowMinutes * 60_000,
        limit: options.max,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (req) => (req.user ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`),
        handler: (_req, _res, next) =>
            next(new AppError(429, "TOO_MANY_REQUESTS", "Trop d'analyses demandées. Réessayez plus tard.")),
    });
