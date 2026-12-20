import type { ApiClient } from "./api-client";

export interface ContentSnapshot {
    title: string;
    siteName?: string;
    siteId?: string;
    contentType?: string;
    jsonSchema: Record<string, unknown>;
    data: Record<string, unknown>;
}

export interface Content extends ContentSnapshot {
    id: string;
    ownerId: string;
    version: number;
    status: "draft" | "published";
    publishedSnapshot?: {
        siteId: string;
        contentType: string;
        title: string;
        data: Record<string, unknown>;
        version: number;
        publishedAt: string;
    };
    createdAt: string;
    updatedAt: string;
}

export interface ContentSite {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    apiKeyActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface UploadedMedia {
    id: string;
    siteId: string;
    mimeType: string;
    size: number;
    createdBy: string;
    createdAt: string;
}

export interface UpdateContentInput extends ContentSnapshot {
    expectedVersion: number;
}

export interface ContentModel {
    list(signal?: AbortSignal): Promise<Content[]>;
    listSites(signal?: AbortSignal): Promise<ContentSite[]>;
    get(id: string, signal?: AbortSignal): Promise<Content>;
    create(input: ContentSnapshot): Promise<Content>;
    update(id: string, input: UpdateContentInput): Promise<Content>;
    publish(id: string, expectedVersion: number): Promise<Content>;
    unpublish(id: string): Promise<Content>;
    uploadMedia(siteId: string, file: File): Promise<{ media: UploadedMedia; url: string }>;
}

/** Accès au CRUD Content via l'API Gateway et le ApiClient authentifié existant. */
export class HttpContentModel implements ContentModel {
    private readonly api: ApiClient;

    constructor(api: ApiClient) {
        this.api = api;
    }

    async list(signal?: AbortSignal): Promise<Content[]> {
        const result = await this.api.request<{ contents: Content[] }>("/content", signal ? { signal } : {});
        return result.contents;
    }

    async listSites(signal?: AbortSignal): Promise<ContentSite[]> {
        const result = await this.api.request<{ sites: ContentSite[] }>("/content/sites", signal ? { signal } : {});
        return result.sites;
    }

    async get(id: string, signal?: AbortSignal): Promise<Content> {
        const result = await this.api.request<{ content: Content }>(`/content/${encodeURIComponent(id)}`, signal ? { signal } : {});
        return result.content;
    }

    async create(input: ContentSnapshot): Promise<Content> {
        const result = await this.api.request<{ content: Content }>("/content", { method: "POST", body: input });
        return result.content;
    }

    async update(id: string, input: UpdateContentInput): Promise<Content> {
        const result = await this.api.request<{ content: Content }>(`/content/${encodeURIComponent(id)}`, {
            method: "PUT",
            body: input,
        });
        return result.content;
    }

    async publish(id: string, expectedVersion: number): Promise<Content> {
        const result = await this.api.request<{ content: Content }>(`/content/${encodeURIComponent(id)}/publish`, {
            method: "POST",
            body: { expectedVersion },
        });
        return result.content;
    }

    async unpublish(id: string): Promise<Content> {
        const result = await this.api.request<{ content: Content }>(`/content/${encodeURIComponent(id)}/publish`, {
            method: "DELETE",
        });
        return result.content;
    }

    async uploadMedia(siteId: string, file: File): Promise<{ media: UploadedMedia; url: string }> {
        return this.api.request(`/content/media?siteId=${encodeURIComponent(siteId)}`, {
            method: "POST",
            rawBody: file,
            contentType: file.type,
        });
    }
}
