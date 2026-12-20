export interface ContentSnapshot {
    title: string;
    siteName?: string;
    siteId?: string;
    contentType: string;
    jsonSchema: Record<string, unknown>;
    data: Record<string, unknown>;
}

export interface PublishedContentSnapshot {
    siteId: string;
    contentType: string;
    title: string;
    data: Record<string, unknown>;
    version: number;
    publishedAt: Date;
}

export interface Content extends ContentSnapshot {
    id: string;
    ownerId: string;
    version: number;
    status: "draft" | "published";
    publishedSnapshot?: PublishedContentSnapshot;
    createdAt: Date;
    updatedAt: Date;
}

export interface ContentRevision extends ContentSnapshot {
    id: string;
    contentId: string;
    version: number;
    changedBy: string;
    createdAt: Date;
}

export type CreateContentInput = ContentSnapshot;

export type UpdateContentInput = ContentSnapshot & {
    expectedVersion: number;
};

export type ContentUpdateResult =
    | { kind: "updated"; content: Content }
    | { kind: "not_found" }
    | { kind: "version_conflict" };

export interface PublicContent {
    id: string;
    type: string;
    title: string;
    data: Record<string, unknown>;
    version: number;
    publishedAt: Date;
}

export interface Site {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    apiKeyActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface SiteCreateInput {
    name: string;
    slug: string;
}

export interface SiteRecord extends Site {
    apiKeyId?: string;
    apiKeyHash?: string;
}

export interface SiteKeyMaterial {
    keyId: string;
    keyHash: string;
}
