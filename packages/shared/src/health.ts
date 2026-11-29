import { Router } from "express";

export type HealthCheck = () => Promise<boolean> | boolean;

/**
 * `GET /health` : état du service et de ses dépendances (ex. MongoDB).
 * Répond 503 si une vérification échoue.
 */
export function healthRouter(service: string, checks: Record<string, HealthCheck> = {}): Router {
    const router = Router();
    router.get("/health", async (_req, res) => {
        const results: Record<string, "up" | "down"> = {};
        for (const [name, check] of Object.entries(checks)) {
            try {
                results[name] = (await check()) ? "up" : "down";
            } catch {
                results[name] = "down";
            }
        }
        const ok = Object.values(results).every((r) => r === "up");
        res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "degraded", service, checks: results });
    });
    return router;
}
