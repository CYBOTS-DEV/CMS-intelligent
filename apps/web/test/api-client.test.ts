import { describe, expect, it } from "vitest";
import { ApiClient, CSRF_HEADER } from "../src/model/api-client";
import { ApiError } from "../src/model/api-error";

type Call = { url: string; init: RequestInit };
const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function client(handler: (call: Call, n: number) => Response, cookie?: string) {
    const calls: Call[] = [];
    const api = new ApiClient({
        fetch: async (url, init) => {
            calls.push({ url, init });
            return handler({ url, init }, calls.length);
        },
        readCookie: () => cookie,
    });
    return { api, calls };
}
const header = (call: Call | undefined, name: string) => (call?.init.headers as Record<string, string> | undefined)?.[name];

describe("ApiClient", () => {
    it("envoie le jeton CSRF du cookie sur les méthodes non sûres, jamais sur GET", async () => {
        const { api, calls } = client(() => json(200, {}), "jeton-csrf");
        await api.request("/x");
        await api.request("/x", { method: "POST", body: {} });
        expect(header(calls[0], CSRF_HEADER)).toBeUndefined();
        expect(header(calls[1], CSRF_HEADER)).toBe("jeton-csrf");
        expect(calls[1]?.init.credentials).toBe("same-origin");
    });

    it("demande un jeton CSRF à l'API s'il n'y a pas de cookie", async () => {
        const { api, calls } = client((c) => (c.url.endsWith("/auth/csrf") ? json(200, { csrfToken: "frais" }) : json(200, {})));
        await api.request("/x", { method: "POST" });
        expect(calls.map((c) => c.url)).toEqual(["/api/auth/csrf", "/api/x"]);
        expect(header(calls[1], CSRF_HEADER)).toBe("frais");
    });

    it("envoie un corps binaire sans le sérialiser en JSON", async () => {
        const { api, calls } = client(() => json(201, { ok: true }), "csrf");
        const image = new Blob(["image-bytes"], { type: "image/png" });
        await api.request("/content/media", {
            method: "POST",
            rawBody: image,
            contentType: image.type,
        });

        expect(calls[0]?.init.body).toBe(image);
        expect(header(calls[0], "Content-Type")).toBe("image/png");
        expect(header(calls[0], CSRF_HEADER)).toBe("csrf");
    });

    it("renouvelle le JWT d'accès sur 401 puis rejoue la requête une seule fois", async () => {
        const { api, calls } = client((c) => {
            if (c.url.endsWith("/auth/refresh")) return json(200, { accessToken: "nouveau" });
            return header(c, "Authorization") === "Bearer nouveau" ? json(200, { ok: true }) : json(401, { error: { code: "UNAUTHORIZED", message: "x" } });
        }, "csrf");
        api.setAccessToken("expiré");
        await expect(api.request("/protegee")).resolves.toEqual({ ok: true });
        expect(calls.map((c) => c.url)).toEqual(["/api/protegee", "/api/auth/refresh", "/api/protegee"]);
    });

    it("signale l'expiration de session si le refresh échoue", async () => {
        let expired = false;
        const { api } = client(() => json(401, { error: { code: "UNAUTHORIZED", message: "Session expirée." } }), "csrf");
        api.onSessionExpired(() => (expired = true));
        api.setAccessToken("expiré");
        await expect(api.request("/protegee")).rejects.toBeInstanceOf(ApiError);
        expect(expired).toBe(true);
        expect(api.hasAccessToken()).toBe(false);
    });

    it("normalise les erreurs de l'API et les erreurs réseau", async () => {
        const { api } = client(() => json(400, { error: { code: "VALIDATION_ERROR", message: "Données invalides.", details: { fieldErrors: { email: ["x"] } } } }));
        const error = await api.request("/x").catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).fieldErrors).toEqual({ email: ["x"] });

        const offline = new ApiClient({ fetch: () => Promise.reject(new TypeError("Failed to fetch")) });
        await expect(offline.request("/x")).rejects.toMatchObject({ code: "NETWORK_ERROR", status: 0 });
    });
});