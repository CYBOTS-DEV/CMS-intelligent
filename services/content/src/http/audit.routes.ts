import { Router } from "express";
import { type AccessTokenService, requireAuth, requireRole } from "@cms-intelligent/shared";
import { auditQuerySchema } from "../domain/audit.schemas.js";
import type { AuditService } from "../services/audit.service.js";

export function createAuditRouter(accessTokens: AccessTokenService, audit: AuditService): Router {
    const router = Router();
    router.use(requireAuth(accessTokens), requireRole("admin"));
    router.get("/", async (req, res) => {
        const query = auditQuerySchema.parse(req.query);
        res.json(await audit.list(query));
    });
    return router;
}
