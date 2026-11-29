import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { ForbiddenError, UnauthorizedError } from "./errors.js";

export const ROLES = ["admin", "editor", "user"] as const;
export type Role = (typeof ROLES)[number];

export interface AuthenticatedUser {
    id: string;
    role: Role;
}

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            user?: AuthenticatedUser;
        }
    }
}

export interface AccessTokenConfig {
    secret: string;
    issuer: string;
    audience: string;
    /** Durée de vie en secondes (courte : quelques minutes). */
    ttlSeconds: number;
}

const ALGORITHM = "HS256" as const;

/**
 * Émission / vérification des JWT d'accès. Le jeton porte l'identifiant et le rôle,
 * ce qui permet aux autres services de contrôler l'accès sans appeler AuthService.
 */
export class AccessTokenService {
    constructor(private readonly config: AccessTokenConfig) {}

    get ttlSeconds(): number {
        return this.config.ttlSeconds;
    }

    sign(user: AuthenticatedUser): string {
        return jwt.sign({ role: user.role, typ: "access" }, this.config.secret, {
            algorithm: ALGORITHM,
            subject: user.id,
            issuer: this.config.issuer,
            audience: this.config.audience,
            expiresIn: this.config.ttlSeconds,
        });
    }

    verify(token: string): AuthenticatedUser {
        let decoded: string | jwt.JwtPayload;
        try {
            decoded = jwt.verify(token, this.config.secret, {
                algorithms: [ALGORITHM],
                issuer: this.config.issuer,
                audience: this.config.audience,
            });
        } catch {
            throw new UnauthorizedError("Jeton d'accès invalide ou expiré.", "INVALID_ACCESS_TOKEN");
        }
        if (
            typeof decoded === "string" ||
            decoded.typ !== "access" ||
            typeof decoded.sub !== "string" ||
            !ROLES.includes(decoded.role as Role)
        ) {
            throw new UnauthorizedError("Jeton d'accès invalide.", "INVALID_ACCESS_TOKEN");
        }
        return { id: decoded.sub, role: decoded.role as Role };
    }
}

/** Exige un en-tête `Authorization: Bearer <jwt>` valide et renseigne `req.user`. */
export const requireAuth = (tokens: AccessTokenService): RequestHandler => (req, _res, next) => {
    const header = req.get("authorization");
    if (!header?.startsWith("Bearer ")) {
        return next(new UnauthorizedError("Jeton d'accès manquant.", "MISSING_ACCESS_TOKEN"));
    }
    try {
        req.user = tokens.verify(header.slice(7).trim());
        next();
    } catch (error) {
        next(error);
    }
};

/** Contrôle d'accès par rôle ; à placer après `requireAuth`. */
export const requireRole = (...allowed: Role[]): RequestHandler => (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!allowed.includes(req.user.role)) return next(new ForbiddenError());
    next();
};
