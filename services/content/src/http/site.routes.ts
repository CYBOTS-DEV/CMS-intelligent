import { Router } from "express";
import { type AccessTokenService, requireAuth, requireRole } from "@cms-intelligent/shared";
import { createSiteSchema, setSiteActiveSchema, siteIdSchema } from "../domain/site.schemas.js";
import type { SiteService } from "../services/site.service.js";

export function createSiteRouter(accessTokens: AccessTokenService, sites: SiteService): Router {
    const router = Router();
    router.use(requireAuth(accessTokens));

    router.get("/", requireRole("admin", "editor"), async (_req, res) => {
        res.json({ sites: await sites.list() });
    });

    router.post("/", requireRole("admin"), async (req, res) => {
        const input = createSiteSchema.parse(req.body);
        const created = await sites.create(input, req.user!.id, req.user!.role);
        res.status(201).json(created);
    });

    router.post("/:id/key", requireRole("admin"), async (req, res) => {
        const id = siteIdSchema.parse(req.params.id);
        res.json(await sites.rotateApiKey(id, req.user!.id, req.user!.role));
    });

    router.delete("/:id/key", requireRole("admin"), async (req, res) => {
        const id = siteIdSchema.parse(req.params.id);
        await sites.revokeApiKey(id, req.user!.id, req.user!.role);
        res.status(204).end();
    });

    router.patch("/:id", requireRole("admin"), async (req, res) => {
        const id = siteIdSchema.parse(req.params.id);
        const { isActive } = setSiteActiveSchema.parse(req.body);
        res.json({ site: await sites.setActive(id, isActive, req.user!.id, req.user!.role) });
    });

    return router;
}
