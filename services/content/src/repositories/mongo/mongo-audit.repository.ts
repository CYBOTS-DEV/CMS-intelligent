import type { AuditEvent, AuditQuery, NewAuditEvent } from "../../domain/audit.js";
import type { AuditRepository } from "../ports.js";
import { AuditEventModel, type AuditEventDocument } from "./audit-event.model.js";

const toAuditEvent = (doc: AuditEventDocument): AuditEvent => ({
    id: doc._id.toString(),
    actorId: doc.actorId,
    actorRole: doc.actorRole as AuditEvent["actorRole"],
    action: doc.action as AuditEvent["action"],
    targetType: doc.targetType as AuditEvent["targetType"],
    targetId: doc.targetId,
    occurredAt: doc.occurredAt,
});

export class MongoAuditRepository implements AuditRepository {
    async record(event: NewAuditEvent, session?: Parameters<AuditRepository["record"]>[1]): Promise<AuditEvent> {
        const [doc] = await AuditEventModel.create([event], session ? { session } : {});
        if (!doc) throw new Error("MongoDB did not return the audit event.");
        return toAuditEvent(doc.toObject() as AuditEventDocument);
    }

    async list(query: AuditQuery): Promise<{ events: AuditEvent[]; total: number }> {
        const filter = {
            ...(query.actorId ? { actorId: query.actorId } : {}),
            ...(query.action ? { action: query.action } : {}),
            ...(query.targetType ? { targetType: query.targetType } : {}),
        };
        const [docs, total] = await Promise.all([
            AuditEventModel.find(filter)
                .sort({ occurredAt: -1, _id: -1 })
                .skip((query.page - 1) * query.limit)
                .limit(query.limit)
                .lean<AuditEventDocument[]>(),
            AuditEventModel.countDocuments(filter),
        ]);
        return { events: docs.map(toAuditEvent), total };
    }
}
