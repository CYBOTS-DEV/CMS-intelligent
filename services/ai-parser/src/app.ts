import express, { type Express, type RequestHandler } from "express";
import helmet from "helmet";
import {
    type AccessTokenService,
    errorHandler,
    healthRouter,
    type Logger,
    notFoundHandler,
    requestId,
} from "@cms-intelligent/shared";
import { analysisRoutes } from "./http/analysis.routes.js";
import type { AnalysisRepository } from "./repositories/analysis.repository.js";
import type { AnalysisService } from "./services/analysis.service.js";

export interface AppDeps {
    accessTokens: AccessTokenService;
    logger: Logger;
    trustProxy: number;
    maxHtmlChars: number;
    analyses: {
        service: AnalysisService;
        repository: AnalysisRepository;
        rateLimiter: RequestHandler;
        providerName: string;
    };
}

/**
 * AiParserService : analyse d'un instantané HTML (DOM rendu) d'un site, détection des sections et
 * champs éditables par un LLM, production d'un JSON Schema (draft 2020-12) validé par Zod et Ajv.
 * Le HTML et la réponse du LLM sont traités comme des données non fiables (voir README).
 */
export function createApp(deps: AppDeps): Express {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", deps.trustProxy);
    app.use(requestId());
    app.use(helmet());
    // Limite d'octets du corps JSON : marge pour l'encodage UTF-8 / JSON ; la limite en caractères est vérifiée par Zod.
    app.use(express.json({ limit: deps.maxHtmlChars * 3 + 64 * 1024 }));

    const router = express.Router();
    router.use(healthRouter("ai-parser-service"));
    router.use(
        analysisRoutes({
            accessTokens: deps.accessTokens,
            service: deps.analyses.service,
            repository: deps.analyses.repository,
            rateLimiter: deps.analyses.rateLimiter,
            providerName: deps.analyses.providerName,
            maxHtmlChars: deps.maxHtmlChars,
        }),
    );
    app.use("/api/ai", router);

    app.use(notFoundHandler());
    app.use(errorHandler(deps.logger));
    return app;
}
