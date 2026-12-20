import express, { type Express } from "express";
import helmet from "helmet";
import {
    type AccessTokenService,
    errorHandler,
    healthRouter,
    type HealthCheck,
    type Logger,
    notFoundHandler,
    requestId,
} from "@cms-intelligent/shared";
import { createContentRouter } from "./http/content.routes.js";
import { createPublicContentRouter } from "./http/public-content.routes.js";
import { createSiteRouter } from "./http/site.routes.js";
import { createMediaRouter } from "./http/media.routes.js";
import { createAuditRouter } from "./http/audit.routes.js";
import type { ContentService } from "./services/content.service.js";
import type { MediaService } from "./services/media.service.js";
import type { SiteService } from "./services/site.service.js";
import type { AuditService } from "./services/audit.service.js";

export interface AppDeps {
    accessTokens: AccessTokenService;
    content: ContentService;
    sites: SiteService;
    media: MediaService;
    audit: AuditService;
    logger: Logger;
    trustProxy: number;
    healthChecks?: Record<string, HealthCheck>;
}

export function createApp(deps: AppDeps): Express {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", deps.trustProxy);
    app.use(requestId());
    app.use(helmet());
    app.use(express.json({ limit: "256kb" }));

    app.use("/api/content", healthRouter("content-service", deps.healthChecks));
    app.use("/api/content/public/v1", createPublicContentRouter(deps.content, deps.sites, deps.media));
    app.use("/api/content/media", createMediaRouter(deps.accessTokens, deps.media));
    app.use("/api/content/sites", createSiteRouter(deps.accessTokens, deps.sites));
    app.use("/api/content/audit", createAuditRouter(deps.accessTokens, deps.audit));
    app.use("/api/content", createContentRouter({ accessTokens: deps.accessTokens, service: deps.content }));

    app.use(notFoundHandler());
    app.use(errorHandler(deps.logger));
    return app;
}