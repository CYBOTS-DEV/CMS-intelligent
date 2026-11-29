import type { RequestHandler } from "express";
import type { AuthService } from "../services/auth.service.js";

/**
 * Complète la vérification du JWT (requireAuth) : l'utilisateur doit toujours exister
 * et être actif en base, et son rôle courant fait foi (un rôle modifié s'applique aussitôt).
 */
export const requireActiveUser = (auth: AuthService): RequestHandler => async (req, _res, next) => {
    try {
        if (!req.user) throw new Error("requireActiveUser doit suivre requireAuth");
        const user = await auth.getActiveUser(req.user.id);
        req.user = { id: user.id, role: user.role };
        next();
    } catch (error) {
        next(error);
    }
};
