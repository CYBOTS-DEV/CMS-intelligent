/** Types partagés par la couche Model (contrats de l'API Gateway). */
export type Role = "admin" | "editor" | "user";

export interface User {
    id: string;
    name: string;
    email: string;
    role: Role;
}

export interface Session {
    accessToken: string;
    tokenType: "Bearer";
    expiresIn: number;
    user: User;
}

export type ServiceStatus = "up" | "degraded" | "down";

export interface PlatformHealth {
    status: "ok" | "degraded";
    services: Record<string, ServiceStatus>;
}

export const ROLE_LABELS: Record<Role, string> = {
    admin: "Administrateur",
    editor: "Éditeur",
    user: "Utilisateur",
};