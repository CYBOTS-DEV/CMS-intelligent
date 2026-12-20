import type { ApiClient } from "./api-client";

export type AuditAction =
    | "content.created"
    | "content.updated"
    | "content.deleted"
    | "content.published"
    | "content.unpublished"
    | "site.created"
    | "site.key.rotated"
    | "site.key.revoked"
    | "site.updated"
    | "media.uploaded";

export interface AuditEvent {
    id: string;
    actorId: string;
    actorRole: "admin" | "editor" | "user";
    action: AuditAction;
    targetType: "content" | "site" | "media";
    targetId: string;
    occurredAt: string;
}

export interface AuditPage {
    events: AuditEvent[];
    pagination: { page: number; limit: number; total: number; pages: number };
}

export interface AuditModel {
    list(page: number, limit: number): Promise<AuditPage>;
}

export class HttpAuditModel implements AuditModel {
    private readonly api: ApiClient;

    constructor(api: ApiClient) {
        this.api = api;
    }

    list(page: number, limit: number): Promise<AuditPage> {
        const query = new URLSearchParams({ page: String(page), limit: String(limit) });
        return this.api.request<AuditPage>(`/content/audit?${query}`);
    }
}
