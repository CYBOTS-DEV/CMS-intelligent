import { ApiError } from "./api-error";
import type { ApiClient } from "./api-client";
import type { PlatformHealth } from "./types";

export interface HealthModel {
    getPlatformHealth(signal?: AbortSignal): Promise<PlatformHealth>;
}

/** État agrégé des microservices, fourni par l'API Gateway (`GET /api/health`). */
export class HttpHealthModel implements HealthModel {
    private readonly api: ApiClient;

    constructor(api: ApiClient) {
        this.api = api;
    }

    async getPlatformHealth(signal?: AbortSignal): Promise<PlatformHealth> {
        try {
            return await this.api.request<PlatformHealth>("/health", { auth: false, ...(signal ? { signal } : {}) });
        } catch (error) {
            // 503 = au moins un service indisponible : le corps décrit quand même l'état.
            if (error instanceof ApiError && error.status === 503 && isHealth(error.details)) return error.details;
            throw error;
        }
    }
}

const isHealth = (value: unknown): value is PlatformHealth =>
    typeof value === "object" && value !== null && "services" in value;