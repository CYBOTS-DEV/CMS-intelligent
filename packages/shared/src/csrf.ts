import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { CookieOptions, RequestHandler, Response } from "express";
import { ForbiddenError } from "./errors.js";

export const CSRF_COOKIE = "cms_csrf";
export const CSRF_HEADER = "x-csrf-token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfConfig {
    /** Secret HMAC (≥ 32 caractères) : le jeton est signé (« signed double submit cookie »). */
    secret: string;
    /** Origines autorisées : contrôle complémentaire de l'en-tête Origin lorsqu'il est présent. */
    allowedOrigins: string[];
}

/**
 * Protection CSRF « double submit » signée (recommandation OWASP) :
 * le jeton est déposé dans un cookie lisible (non HttpOnly, SameSite=Strict, Secure)
 * et doit être renvoyé à l'identique dans l'en-tête `X-CSRF-Token`.
 */
export class CsrfProtection {
    constructor(private readonly config: CsrfConfig) {}

    readonly cookieOptions: CookieOptions = {
        httpOnly: false,
        secure: true,
        sameSite: "strict",
        path: "/",
    };

    generate(): string {
        const nonce = randomBytes(32).toString("base64url");
        return `${nonce}.${this.sign(nonce)}`;
    }

    /** Génère un jeton, le dépose en cookie et le retourne (à exposer via GET /csrf). */
    issue(res: Response): string {
        const token = this.generate();
        res.cookie(CSRF_COOKIE, token, this.cookieOptions);
        return token;
    }

    isValid(cookieToken: unknown, headerToken: unknown): boolean {
        if (typeof cookieToken !== "string" || typeof headerToken !== "string") return false;
        if (!safeEqual(cookieToken, headerToken)) return false;
        const [nonce, signature, ...rest] = cookieToken.split(".");
        if (!nonce || !signature || rest.length > 0) return false;
        return safeEqual(signature, this.sign(nonce));
    }

    /** Middleware : vérifie les méthodes non sûres (POST, PUT, PATCH, DELETE). */
    middleware(): RequestHandler {
        return (req, _res, next) => {
            if (SAFE_METHODS.has(req.method)) return next();
            const origin = req.get("origin");
            if (origin && !this.config.allowedOrigins.includes(origin)) {
                return next(new ForbiddenError("Origine non autorisée.", "ORIGIN_NOT_ALLOWED"));
            }
            const cookies = (req as { cookies?: Record<string, unknown> }).cookies ?? {};
            if (!this.isValid(cookies[CSRF_COOKIE], req.get(CSRF_HEADER))) {
                return next(new ForbiddenError("Jeton CSRF manquant ou invalide.", "CSRF_INVALID"));
            }
            next();
        };
    }

    private sign(nonce: string): string {
        return createHmac("sha256", this.config.secret).update(nonce).digest("base64url");
    }
}

function safeEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && timingSafeEqual(ba, bb);
}
