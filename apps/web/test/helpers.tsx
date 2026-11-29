import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { AppProviders } from "../src/app/app";
import { AppRoutes } from "../src/app/app-routes";
import { ApiClient } from "../src/model/api-client";
import { ApiError } from "../src/model/api-error";
import type { AuthModel, LoginInput } from "../src/model/auth.model";
import type { HealthModel } from "../src/model/health.model";
import type { PlatformHealth, User } from "../src/model/types";
import type { Dependencies } from "../src/presenters/dependencies";

export const ADMIN: User = { id: "u1", name: "Alice Martin", email: "alice@example.test", role: "admin" };
export const EDITOR: User = { id: "u2", name: "Éric Dupont", email: "eric@example.test", role: "editor" };

/** Faux modèle d'authentification (aucun réseau). */
export class FakeAuthModel implements AuthModel {
    session: User | null;
    accounts: Record<string, { password: string; user: User }>;

    constructor(session: User | null = null, accounts: Record<string, { password: string; user: User }> = {}) {
        this.session = session;
        this.accounts = accounts;
    }
    restore = async () => this.session;
    login = async ({ email, password }: LoginInput) => {
        const account = this.accounts[email];
        if (!account || account.password !== password) {
            throw new ApiError(401, "INVALID_CREDENTIALS", "Identifiants invalides.");
        }
        this.session = account.user;
        return account.user;
    };
    logout = async () => {
        this.session = null;
    };
}

export class FakeHealthModel implements HealthModel {
    result: PlatformHealth | Error;

    constructor(result: PlatformHealth | Error = { status: "ok", services: { auth: "up", "ai-parser": "up", content: "up" } }) {
        this.result = result;
    }
    getPlatformHealth = async () => {
        if (this.result instanceof Error) throw this.result;
        return this.result;
    };
}

export function renderApp(path: string, deps: Partial<Dependencies> = {}) {
    const full: Dependencies = {
        api: new ApiClient({ fetch: () => Promise.reject(new Error("réseau désactivé en test")) }),
        auth: new FakeAuthModel(),
        health: new FakeHealthModel(),
        ...deps,
    };
    return render(
        <MemoryRouter initialEntries={[path]}>
            <AppProviders deps={full}>
                <AppRoutes />
            </AppProviders>
        </MemoryRouter>,
    );
}