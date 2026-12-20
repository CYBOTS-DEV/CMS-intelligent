import type { Role } from "@cms-intelligent/shared";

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

export type AuditTargetType = "content" | "site" | "media";

export interface NewAuditEvent {
    actorId: string;
    actorRole: Role;
    action: AuditAction;
    targetType: AuditTargetType;
    targetId: string;
}

export interface AuditEvent extends NewAuditEvent {
    id: string;
    occurredAt: Date;
}

export interface AuditQuery {
    page: number;
    limit: number;
    actorId?: string;
    action?: AuditAction;
    targetType?: AuditTargetType;
}

export interface AuditPage {
    events: AuditEvent[];
    pagination: { page: number; limit: number; total: number; pages: number };
}
