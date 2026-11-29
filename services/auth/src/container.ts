import { AccessTokenService, createLogger, CsrfProtection, type Logger } from "@cms-intelligent/shared";
import type { AuthEnv } from "./config/env.js";
import type { RefreshTokenRepository, UserRepository } from "./repositories/ports.js";
import { MongoRefreshTokenRepository } from "./repositories/mongo/mongo-refresh-token.repository.js";
import { MongoUserRepository } from "./repositories/mongo/mongo-user.repository.js";
import { AuthService } from "./services/auth.service.js";
import { BcryptPasswordHasher, type PasswordHasher } from "./services/password-hasher.js";

export interface Container {
    env: AuthEnv;
    logger: Logger;
    accessTokens: AccessTokenService;
    csrf: CsrfProtection;
    auth: AuthService;
}

export interface ContainerOverrides {
    users?: UserRepository;
    refreshTokens?: RefreshTokenRepository;
    hasher?: PasswordHasher;
    logger?: Logger;
}

/**
 * Racine de composition (injection de dépendances manuelle) : c'est le seul endroit
 * qui choisit les implémentations concrètes. Les tests y injectent des doublures.
 */
export function createContainer(env: AuthEnv, overrides: ContainerOverrides = {}): Container {
    const logger = overrides.logger ?? createLogger("auth-service", env.LOG_LEVEL);
    const accessTokens = new AccessTokenService({
        secret: env.JWT_ACCESS_SECRET,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        ttlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
    });
    const csrf = new CsrfProtection({ secret: env.CSRF_SECRET, allowedOrigins: env.ALLOWED_ORIGINS });
    const auth = new AuthService({
        users: overrides.users ?? new MongoUserRepository(),
        refreshTokens: overrides.refreshTokens ?? new MongoRefreshTokenRepository(),
        hasher: overrides.hasher ?? new BcryptPasswordHasher(),
        accessTokens,
        refreshTokenTtlMs: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
        logger,
    });
    return { env, logger, accessTokens, csrf, auth };
}