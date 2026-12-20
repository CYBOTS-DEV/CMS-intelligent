import cors from "cors";
import express, { type Express } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { createProxyMiddleware } from "http-proxy-middleware";
import { AppError, errorHandler, type Logger, notFoundHandler, requestId } from "@cms-intelligent/shared";
import { aggregatedHealth, type Fetcher } from "./health.js";
import type { ServiceRoute } from "./routes.js";

export interface GatewayDeps {
    routes: ServiceRoute[];
    allowedOrigins: string[];
    trustProxy: number;
    rateLimit: { windowMs: number; max: number };
    logger: Logger;
    fetcher?: Fetcher;
}

/**
 * API Gateway : processus indépendant, point d'entrée unique du front-end.
 * Responsabilités transverses : en-têtes de sécurité, CORS en liste blanche, limitation
 * globale du débit, identifiant de requête, puis relais HTTP vers le microservice concerné.
 * L'authentification, le CSRF et les rôles restent vérifiés par chaque service (défense en profondeur).
 */
export function createGateway(deps: GatewayDeps): Express {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", deps.trustProxy);

    app.use(requestId());
    app.use(helmet());
    app.use((req, res, next) => {
        const externalRead = req.path.startsWith("/api/content/public/v1/");
        if (!externalRead) return next();

        if (req.method === "OPTIONS" && req.get("access-control-request-method") !== "GET") return next();
        const origin = req.get("origin");
        if (origin && origin !== "null") {
            res.setHeader("Access-Control-Allow-Origin", origin);
            res.vary("Origin");
        }
        if (req.method === "OPTIONS") {
            res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "Accept, X-API-Key");
            res.setHeader("Access-Control-Max-Age", "600");
            return res.status(204).end();
        }
        next();
    });
    app.use(
        cors({
            origin: (origin, callback) => callback(null, !origin || deps.allowedOrigins.includes(origin)),
            credentials: true,
            methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
            allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token", "X-Request-Id"],
            maxAge: 600,
        }),
    );
    app.use(
        rateLimit({
            windowMs: deps.rateLimit.windowMs,
            limit: deps.rateLimit.max,
            standardHeaders: "draft-8",
            legacyHeaders: false,
            handler: (_req, _res, next) =>
                next(new AppError(429, "TOO_MANY_REQUESTS", "Trop de requêtes. Réessayez plus tard.")),
        }),
    );

    app.get("/api/health", aggregatedHealth(deps.routes, deps.fetcher));

    // Aucun parsing du corps avant le relais : le flux est transmis intact au service.
    for (const route of deps.routes) {
        app.use(
            createProxyMiddleware({
                target: route.target,
                pathFilter: (path) =>
                    [route.prefix, ...(route.aliases ?? [])].some((prefix) => path === prefix || path.startsWith(`${prefix}/`)),
                xfwd: true,
                // Seul le délai côté service est borné : à expiration, la réponse est un 502 JSON
                // (l'option `timeout` couperait la socket du client sans réponse).
                proxyTimeout: route.timeoutMs,
                on: {
                    error: (error, _req, res) => {
                        deps.logger.warn("Service injoignable", { service: route.name, error: error.message });
                        if ("writeHead" in res && !res.headersSent) {
                            res.writeHead(502, { "Content-Type": "application/json" });
                            res.end(
                                JSON.stringify({
                                    error: { code: "BAD_GATEWAY", message: "Service temporairement indisponible." },
                                }),
                            );
                        } else {
                            res.destroy();
                        }
                    },
                },
            }),
        );
    }

    app.use(notFoundHandler());
    app.use(errorHandler(deps.logger));
    return app;
}