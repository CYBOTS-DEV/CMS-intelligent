import type { RequestHandler } from "express";
import type { ServiceRoute } from "./routes.js";

export type ServiceStatus = "up" | "degraded" | "down";

export type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<{ status: number }>;

/**
 * `GET /api/health` : agrège l'état de chaque microservice (appel HTTP à `<prefix>/health`).
 * Ne renvoie que des statuts, jamais de détails internes.
 */
export const aggregatedHealth =
    (routes: ServiceRoute[], fetcher: Fetcher = fetch, timeoutMs = 2000): RequestHandler =>
    async (_req, res) => {
        const entries = await Promise.all(
            routes.map(async (route): Promise<[string, ServiceStatus]> => {
                try {
                    const response = await fetcher(`${route.target}${route.prefix}/health`, {
                        signal: AbortSignal.timeout(timeoutMs),
                    });
                    if (response.status === 200) return [route.name, "up"];
                    return [route.name, response.status === 503 ? "degraded" : "down"];
                } catch {
                    return [route.name, "down"];
                }
            }),
        );
        const services = Object.fromEntries(entries);
        const ok = entries.every(([, status]) => status === "up");
        res.set("Cache-Control", "no-store");
        res.status(ok ? 200 : 503).json({ status: ok ? "ok" : "degraded", service: "gateway", services });
    };