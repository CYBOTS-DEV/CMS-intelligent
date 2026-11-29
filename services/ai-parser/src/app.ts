import express, { type Express } from "express";
import helmet from "helmet";
import {
    type AccessTokenService,
    errorHandler,
    healthRouter,
    type Logger,
    notFoundHandler,
    requestId,
    requireAuth,
} from "@cms-intelligent/shared";

export interface AppDeps {
    accessTokens: AccessTokenService;
    logger: Logger;
    trustProxy: number;
}

/**
 * AiParserService — SQUELETTE (mois 1).
 * Rôle prévu : analyse du code source / DOM des sites Lovable, détection des sections et champs éditables par LLM, génération et validation de JSON Schema.
 * Mois 1 : seuls le contrôle de santé et la vérification du JWT d'accès sont en place ;
 * aucune fonctionnalité métier n'est implémentée.
 */
export function createApp(deps: AppDeps): Express {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", deps.trustProxy);
    app.use(requestId());
    app.use(helmet());
    app.use(express.json({ limit: "100kb" }));

    const router = express.Router();
    router.use(healthRouter("ai-parser-service"));
    router.get("/status", requireAuth(deps.accessTokens), (_req, res) => {
        res.json({ service: "ai-parser-service", implemented: false, message: "Fonctionnalités prévues pour les mois suivants." });
    });
    app.use("/api/ai", router);

    app.use(notFoundHandler());
    app.use(errorHandler(deps.logger));
    return app;
}