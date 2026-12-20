import express, { Router } from "express";
import { type AccessTokenService, requireAuth, requireRole } from "@cms-intelligent/shared";
import { siteIdSchema } from "../domain/site.schemas.js";
import { MAX_MEDIA_BYTES } from "../services/media.service.js";
import type { MediaService } from "../services/media.service.js";

const acceptedMimeTypes = ["image/png", "image/jpeg", "image/webp"];

export function createMediaRouter(accessTokens: AccessTokenService, media: MediaService): Router {
    const router = Router();
    router.use(requireAuth(accessTokens), requireRole("admin", "editor"));

    router.post(
        "/",
        express.raw({ type: acceptedMimeTypes, limit: MAX_MEDIA_BYTES }),
        async (req, res) => {
            const siteId = siteIdSchema.parse(req.query.siteId);
            const mimeType = req.get("content-type")?.split(";", 1)[0]?.trim() ?? "";
            const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
            const uploaded = await media.upload(siteId, mimeType, bytes, req.user!.id, req.user!.role);
            res.status(201).json({
                media: uploaded,
                url: `/api/content/public/v1/media/${encodeURIComponent(uploaded.id)}`,
            });
        },
    );

    return router;
}
