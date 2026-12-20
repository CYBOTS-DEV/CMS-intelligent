import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import {
    type AccessTokenService,
    type CsrfProtection,
    errorHandler,
    type HealthCheck,
    healthRouter,
    type Logger,
    notFoundHandler,
    requestId,
} from "@cms-intelligent/shared";
import { createAdminRouter, createAuthRouter } from "./http/auth.routes.js";
import { createRateLimiters } from "./http/rate-limit.js";
import type { AuthService } from "./services/auth.service.js";

export interface AppDeps {
    auth: AuthService;
    accessTokens: AccessTokenService;
    csrf: CsrfProtection;
    logger: Logger;
    publicRegistration: boolean;
    trustProxy: number;
    healthChecks?: Record<string, HealthCheck>;
}

/** Fabrique de l'application Express (aucune connexion ni écoute : testable avec Supertest). */
export function createApp(deps: AppDeps): Express {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", deps.trustProxy);

    app.use(requestId());
    app.use(helmet());
    app.use(express.json({ limit: "20kb" }));
    app.use(cookieParser());

    app.use("/api/auth", healthRouter("auth-service", deps.healthChecks));
    app.use(
        "/api/auth",
        createAuthRouter({
            auth: deps.auth,
            accessTokens: deps.accessTokens,
            csrf: deps.csrf,
            limiters: createRateLimiters(),
            publicRegistration: deps.publicRegistration,
        }),
    );
    app.use("/api/admin", createAdminRouter({ auth: deps.auth, accessTokens: deps.accessTokens }));

    app.use(notFoundHandler());
    app.use(errorHandler(deps.logger));
    return app;
}