/**
 * Table de routage de la gateway : préfixe public -> microservice.
 * Le chemin complet est conservé (ex. /api/auth/login est transmis tel quel à AuthService).
 */
export interface ServiceRoute {
    name: string;
    prefix: string;
    target: string;
}

export interface ServiceTargets {
    auth: string;
    aiParser: string;
    content: string;
}

export const buildRoutes = (targets: ServiceTargets): ServiceRoute[] => [
    { name: "auth-service", prefix: "/api/auth", target: targets.auth },
    { name: "ai-parser-service", prefix: "/api/ai", target: targets.aiParser },
    { name: "content-service", prefix: "/api/content", target: targets.content },
];