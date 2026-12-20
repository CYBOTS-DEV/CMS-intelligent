import { ApiError, NETWORK_ERROR_CODE } from "./api-error";

export const CSRF_COOKIE = "cms_csrf";
export const CSRF_HEADER = "X-CSRF-Token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    rawBody?: BodyInit;
    contentType?: string;
    /** Joindre le JWT d'accès et tenter un refresh sur 401 (vrai par défaut). */
    auth?: boolean;
    signal?: AbortSignal;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
    baseUrl?: string;
    fetch?: FetchLike;
    /** Lecture du cookie CSRF (injectable pour les tests). */
    readCookie?: (name: string) => string | undefined;
}

const readDocumentCookie = (name: string): string | undefined => {
    if (typeof document === "undefined") return undefined;
    const entry = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
    return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
};

/**
 * Client HTTP de l'API Gateway.
 * - Le JWT d'accès est conservé uniquement en mémoire (jamais dans localStorage).
 * - Le refresh token reste dans un cookie HttpOnly géré par le navigateur.
 * - Les méthodes non sûres envoient le jeton CSRF (double submit) en en-tête.
 * - Sur 401, une seule tentative de refresh est faite puis la requête est rejouée.
 */
export class ApiClient {
    private accessToken: string | null = null;
    private csrfToken: string | null = null;
    private refreshInFlight: Promise<string | null> | null = null;
    private readonly baseUrl: string;
    private readonly fetchImpl: FetchLike;
    private readonly readCookie: (name: string) => string | undefined;
    private sessionExpiredHandler: (() => void) | null = null;

    constructor({ baseUrl = "/api", fetch: fetchImpl, readCookie = readDocumentCookie }: ApiClientOptions = {}) {
        this.baseUrl = baseUrl;
        this.fetchImpl = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
        this.readCookie = readCookie;
    }

    /** Enregistre le callback appelé quand la session ne peut plus être renouvelée. Retourne la désinscription. */
    onSessionExpired(handler: () => void): () => void {
        this.sessionExpiredHandler = handler;
        return () => {
            if (this.sessionExpiredHandler === handler) this.sessionExpiredHandler = null;
        };
    }

    setAccessToken(token: string | null): void {
        this.accessToken = token;
    }

    hasAccessToken(): boolean {
        return this.accessToken !== null;
    }

    async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
        const response = await this.send(path, options);
        if (response.status === 401 && options.auth !== false) {
            const token = await this.refreshAccessToken();
            if (token) return this.parse<T>(await this.send(path, options));
            this.sessionExpiredHandler?.();
        }
        return this.parse<T>(response);
    }

    /**
     * Renouvelle le JWT d'accès via le cookie de refresh (rotation côté serveur).
     * Les appels concurrents partagent la même requête.
     */
    refreshAccessToken(): Promise<string | null> {
        this.refreshInFlight ??= this.request<{ accessToken: string }>("/auth/refresh", { method: "POST", auth: false })
            .then(({ accessToken }) => {
                this.accessToken = accessToken;
                return accessToken;
            })
            .catch(() => {
                this.accessToken = null;
                return null;
            })
            .finally(() => {
                this.refreshInFlight = null;
            });
        return this.refreshInFlight;
    }

    private async csrf(forceNew = false): Promise<string> {
        if (!forceNew) {
            const fromCookie = this.readCookie(CSRF_COOKIE);
            if (fromCookie) return fromCookie;
            if (this.csrfToken) return this.csrfToken;
        }
        const { csrfToken } = await this.parse<{ csrfToken: string }>(
            await this.raw("/auth/csrf", { method: "GET", credentials: "same-origin" }),
        );
        this.csrfToken = csrfToken;
        return csrfToken;
    }

    private async send(path: string, options: RequestOptions, csrfRetry = true): Promise<Response> {
        const method = options.method ?? "GET";
        if (options.body !== undefined && options.rawBody !== undefined) {
            throw new TypeError("Une requête ne peut pas contenir simultanément un corps JSON et un corps brut.");
        }
        const headers: Record<string, string> = { Accept: "application/json" };
        if (options.body !== undefined) headers["Content-Type"] = "application/json";
        if (options.rawBody !== undefined && options.contentType) headers["Content-Type"] = options.contentType;
        if (options.auth !== false && this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
        if (!SAFE_METHODS.has(method)) headers[CSRF_HEADER] = await this.csrf();

        const response = await this.raw(path, {
            method,
            headers,
            credentials: "same-origin",
            ...(options.body !== undefined
                ? { body: JSON.stringify(options.body) }
                : options.rawBody !== undefined
                  ? { body: options.rawBody }
                  : {}),
            ...(options.signal ? { signal: options.signal } : {}),
        });

        // Jeton CSRF expiré ou absent : on en redemande un et on rejoue une fois.
        if (response.status === 403 && csrfRetry && !SAFE_METHODS.has(method)) {
            const code = await response.clone().json().then((b: { error?: { code?: string } }) => b.error?.code, () => undefined);
            if (code === "CSRF_INVALID") {
                this.csrfToken = null;
                await this.csrf(true);
                return this.send(path, options, false);
            }
        }
        return response;
    }

    private async raw(path: string, init: RequestInit): Promise<Response> {
        try {
            return await this.fetchImpl(`${this.baseUrl}${path}`, init);
        } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") throw error;
            throw new ApiError(0, NETWORK_ERROR_CODE, "Impossible de joindre le serveur. Vérifiez que les services sont démarrés.");
        }
    }

    private async parse<T>(response: Response): Promise<T> {
        if (response.status === 204) return undefined as T;
        const body: unknown = await response.json().catch(() => undefined);
        if (!response.ok) {
            const error = (body as { error?: { code?: string; message?: string; details?: unknown } } | undefined)?.error;
            throw new ApiError(
                response.status,
                error?.code ?? "HTTP_ERROR",
                error?.message ?? `Erreur HTTP ${response.status}.`,
                // Sans enveloppe `error` (ex. santé 503), le corps complet est conservé.
                error ? error.details : body,
            );
        }
        return body as T;
    }
}