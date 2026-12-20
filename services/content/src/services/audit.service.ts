import type { AuditEvent, AuditPage, AuditQuery, NewAuditEvent } from "../domain/audit.js";
import type { AuditRepository } from "../repositories/ports.js";

export class AuditService {
    constructor(private readonly repository: AuditRepository) {}

    record(event: NewAuditEvent): Promise<AuditEvent> {
        return this.repository.record(event);
    }

    async list(query: AuditQuery): Promise<AuditPage> {
        const result = await this.repository.list(query);
        return {
            events: result.events,
            pagination: {
                page: query.page,
                limit: query.limit,
                total: result.total,
                pages: Math.ceil(result.total / query.limit),
            },
        };
    }
}
