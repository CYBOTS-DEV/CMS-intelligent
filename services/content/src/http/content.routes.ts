import { Router } from "express";
import { type AccessTokenService, requireAuth, requireRole } from "@cms-intelligent/shared";
import type { ContentService } from "../services/content.service.js";
import { createContentController } from "./content.controller.js";

export interface ContentRouterDeps {
    accessTokens: AccessTokenService;
    service: ContentService;
}

export function createContentRouter({ accessTokens, service }: ContentRouterDeps): Router {
    const router = Router();
    const controller = createContentController(service);
    router.use(requireAuth(accessTokens), requireRole("admin", "editor"));
    router.get("/", controller.list);
    router.post("/", controller.create);
    router.get("/:id/versions", controller.revisions);
    router.post("/:id/publish", controller.publish);
    router.delete("/:id/publish", controller.unpublish);
    router.get("/:id", controller.get);
    router.put("/:id", controller.update);
    router.delete("/:id", controller.delete);
    return router;
}
