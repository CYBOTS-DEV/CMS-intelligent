import { Router } from "express";
import type { Site } from "../domain/content.js";
import { contentIdSchema, publicContentQuerySchema } from "../domain/content.schemas.js";
import type { ContentService } from "../services/content.service.js";
import type { MediaService } from "../services/media.service.js";
import type { SiteService } from "../services/site.service.js";

export function createPublicContentRouter(content: ContentService, sites: SiteService, media: MediaService): Router {
    const router = Router();
    router.use(async (req, res, next) => {
        res.locals.site = await sites.authenticate(req.get("x-api-key"));
        next();
    });
    router.use((_req, res, next) => {
        res.setHeader("Cache-Control", "private, no-store");
        next();
    });

    router.get("/contents", async (req, res) => {
        const query = publicContentQuerySchema.parse(req.query);
        const site = res.locals.site as Site;
        res.json(await content.listPublished(site, query.type, query.page, query.limit));
    });

    router.get("/contents/:id", async (req, res) => {
        const id = contentIdSchema.parse(req.params.id);
        const site = res.locals.site as Site;
        res.json({ content: await content.getPublished(site, id) });
    });

    router.get("/media/:id", async (req, res) => {
        const id = req.params.id;
        const site = res.locals.site as Site;
        const result = await media.read(site.id, id);
        res.setHeader("Content-Type", result.media.mimeType);
        res.setHeader("Content-Length", result.bytes.length);
        res.setHeader("Content-Disposition", "inline");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.end(result.bytes);
    });

    return router;
}
