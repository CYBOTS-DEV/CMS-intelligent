import type { ApiClient } from "./api-client";
import type { Session, User } from "./types";

export interface LoginInput {
    email: string;
    password: string;
}

/** Contrat du modèle d'authentification (injectable / remplaçable en test). */
export interface AuthModel {
    login(input: LoginInput): Promise<User>;
    /** Restaure la session au chargement grâce au cookie de refresh, sinon `null`. */
    restore(): Promise<User | null>;
    logout(): Promise<void>;
}

export class HttpAuthModel implements AuthModel {
    private readonly api: ApiClient;

    constructor(api: ApiClient) {
        this.api = api;
    }

    async login(input: LoginInput): Promise<User> {
        const session = await this.api.request<Session>("/auth/login", { method: "POST", body: input, auth: false });
        this.api.setAccessToken(session.accessToken);
        return session.user;
    }

    async restore(): Promise<User | null> {
        const token = await this.api.refreshAccessToken();
        if (!token) return null;
        const { user } = await this.api.request<{ user: User }>("/auth/me");
        return user;
    }

    async logout(): Promise<void> {
        try {
            await this.api.request<void>("/auth/logout", { method: "POST", auth: false });
        } finally {
            this.api.setAccessToken(null);
        }
    }
}