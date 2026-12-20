import { describe, expect, it } from "vitest";
import { ApiClient } from "../src/model/api-client";
import { HttpContentModel } from "../src/model/content.model";

describe("HttpContentModel", () => {
    it("utilise le client API authentifié pour lister, créer, charger et versionner", async () => {
        const calls: Array<{ url: string; init: RequestInit }> = [];
        const content = {
            id: "0123456789abcdef01234567",
            ownerId: "editor-1",
            title: "Accueil",
            version: 1,
            contentType: "page",
            status: "draft",
            createdAt: "2026-12-20T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
            jsonSchema: { type: "object" },
            data: { hero: { title: "Bonjour" } },
        };
        const api = new ApiClient({
            fetch: async (url, init) => {
                calls.push({ url, init });
                if (url.endsWith("/content")) {
                    return new Response(JSON.stringify(init.method === "POST" ? { content } : { contents: [content] }), {
                        status: init.method === "POST" ? 201 : 200,
                    });
                }
                return new Response(JSON.stringify({ content }), { status: 200 });
            },
            readCookie: () => "csrf-test",
        });
        api.setAccessToken("access-test");
        const model = new HttpContentModel(api);

        expect(await model.list()).toEqual([content]);
        expect(await model.create({ title: "Accueil", jsonSchema: content.jsonSchema, data: content.data })).toEqual(content);
        expect(await model.get(content.id)).toEqual(content);
        const updated = await model.update(content.id, {
            title: "Accueil modifié",
            jsonSchema: content.jsonSchema,
            data: content.data,
            expectedVersion: 1,
        });

        expect(updated).toEqual(content);
        expect(calls.map(({ url, init }) => [url, init.method])).toEqual([
            ["/api/content", "GET"],
            ["/api/content", "POST"],
            [`/api/content/${content.id}`, "GET"],
            [`/api/content/${content.id}`, "PUT"],
        ]);
        expect(JSON.parse(String(calls[3]?.init.body))).toMatchObject({ expectedVersion: 1 });
        expect((calls[1]?.init.headers as Record<string, string>).Authorization).toBe("Bearer access-test");
        expect((calls[1]?.init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-test");
    });
});
