import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { type AccessTokenService, NotFoundError, requireAuth, requireRole } from "@cms-intelligent/shared";
import { createAnalyzeRequestSchema, JSON_SCHEMA_DIALECT, SECTION_KINDS, FIELD_TYPES } from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";
import { PROMPT_VERSION } from "../prompt/prompt-builder.js";
import type { AnalysisRepository } from "../repositories/analysis.repository.js";
import type { AnalysisService } from "../services/analysis.service.js";

export interface AnalysisRoutesDeps {
    accessTokens: AccessTokenService;
    service: AnalysisService;
    repository: AnalysisRepository;
    rateLimiter: RequestHandler;
    providerName: string;
    maxHtmlChars: number;
}

const idParamSchema = z.object({ id: z.uuid() });

/**
 * Routes de l'AiParserService (montées sous /api/ai).
 * Accès : rôles « admin » et « editor » ; le rôle « user » reçoit 403.
 * Authentification par en-tête Bearer uniquement (aucun cookie) : le CSRF ne s'applique pas à ces routes.
 */
export function analysisRoutes(deps: AnalysisRoutesDeps): Router {
    const router = Router();
    const analyzeSchema = createAnalyzeRequestSchema(deps.maxHtmlChars);
    router.use(requireAuth(deps.accessTokens), requireRole("admin", "editor"));

    /** Capacités et limites, pour informer l'interface (aucun secret). */
    router.get("/capabilities", (_req, res) => {
        res.json({
            inputFormats: ["html"],
            urlFetching: false,
            maxHtmlChars: deps.maxHtmlChars,
            provider: deps.providerName,
            promptVersion: PROMPT_VERSION,
            jsonSchemaDialect: JSON_SCHEMA_DIALECT,
            sectionKinds: SECTION_KINDS,
            fieldTypes: FIELD_TYPES,
            limits: { maxSections: LIMITS.maxSections, maxFieldsPerSection: LIMITS.maxFieldsPerSection, maxListItems: LIMITS.maxListItems },
        });
    });

    router.post("/analyses", deps.rateLimiter, async (req, res) => {
        const input = analyzeSchema.parse(req.body);
        // Annule l'appel au LLM si le client abandonne la requête.
        const controller = new AbortController();
        res.on("close", () => {
            if (!res.writableFinished) controller.abort();
        });
        const result = await deps.service.analyze(input, req.user!, controller.signal);
        res.status(201).json(result);
    });

    router.get("/analyses/:id", async (req, res) => {
        const { id } = idParamSchema.parse(req.params);
        const found = await deps.repository.findById(id);
        // 404 (et non 403) pour ne pas révéler l'existence d'une analyse d'un autre utilisateur.
        if (!found || (found.ownerId !== req.user!.id && req.user!.role !== "admin")) {
            throw new NotFoundError("Analyse introuvable.");
        }
        res.json(found.result);
    });

    return router;
}
