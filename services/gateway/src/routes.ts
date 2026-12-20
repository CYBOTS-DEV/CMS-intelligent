/**
 * Table de routage de la gateway : préfixe public -> microservice.
 * Le chemin complet est conservé (ex. /api/auth/login est transmis tel quel à AuthService).
 */
export interface ServiceRoute {
    name: string;
    prefix: string;
    aliases?: string[];
    target: string;
    /** Délai maximal d'attente de la réponse du service (ms). */
    timeoutMs: number;
}

export interface ServiceTargets {
    auth: string;
    aiParser: string;
    content: string;
}

export interface RouteTimeouts {
    defaultMs: number;
    /** Une analyse IA attend le LLM : délai plus long, supérieur à LLM_TIMEOUT_MS de l'AiParserService. */
    aiParserMs: number;
}

export const DEFAULT_TIMEOUTS: RouteTimeouts = { defaultMs: 15_000, aiParserMs: 60_000 };

export const buildRoutes = (targets: ServiceTargets, timeouts: RouteTimeouts = DEFAULT_TIMEOUTS): ServiceRoute[] => [
    {
        name: "auth-service",
        prefix: "/api/auth",
        aliases: ["/api/admin"],
        target: targets.auth,
        timeoutMs: timeouts.defaultMs,
    },
    { name: "ai-parser-service", prefix: "/api/ai", target: targets.aiParser, timeoutMs: timeouts.aiParserMs },
    { name: "content-service", prefix: "/api/content", target: targets.content, timeoutMs: timeouts.defaultMs },
];