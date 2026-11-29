import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError, NotFoundError } from "./errors.js";
import type { Logger } from "./logger.js";

export const REQUEST_ID_HEADER = "x-request-id";

/** Propage (ou crée) un identifiant de requête pour corréler les logs entre services. */
export const requestId = (): RequestHandler => (req, res, next) => {
    const incoming = req.get(REQUEST_ID_HEADER);
    const id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    req.headers[REQUEST_ID_HEADER] = id;
    res.setHeader(REQUEST_ID_HEADER, id);
    next();
};

export const notFoundHandler = (): RequestHandler => (_req, _res, next) => {
    next(new NotFoundError("Route introuvable."));
};

/**
 * Gestionnaire d'erreurs centralisé : réponse JSON homogène
 * `{ error: { code, message, details? } }`, sans fuite de pile en réponse.
 */
export const errorHandler = (logger: Logger): ErrorRequestHandler => (err, req, res, _next) => {
    let status = 500;
    let body: { code: string; message: string; details?: unknown } = {
        code: "INTERNAL_ERROR",
        message: "Une erreur interne est survenue.",
    };

    if (err instanceof AppError) {
        status = err.status;
        body = { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) };
    } else if (isZodError(err)) {
        status = 400;
        body = { code: "VALIDATION_ERROR", message: "Données invalides.", details: fieldErrors(err.issues) };
    } else if (isBodyParserError(err)) {
        status = err.status;
        body =
            err.type === "entity.too.large"
                ? { code: "PAYLOAD_TOO_LARGE", message: "Corps de requête trop volumineux." }
                : { code: "BAD_REQUEST", message: "Corps de requête invalide." };
    }

    if (status >= 500) {
        logger.error("Erreur non gérée", {
            requestId: req.get(REQUEST_ID_HEADER),
            path: req.path,
            error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : String(err),
        });
    }

    res.status(status).json({ error: body });
};

type Issue = { path: PropertyKey[]; message: string };

/** Reconnaît aussi une ZodError issue d'une autre copie du paquet zod. */
function isZodError(err: unknown): err is { issues: Issue[] } {
    return err instanceof ZodError || (err instanceof Error && err.name === "ZodError" && "issues" in err);
}

/** `{ champ: [messages] }` — seuls les messages sont renvoyés, jamais les valeurs reçues. */
function fieldErrors(issues: Issue[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const issue of issues) {
        const key = issue.path.length ? issue.path.map(String).join(".") : "_";
        (out[key] ??= []).push(issue.message);
    }
    return out;
}

function isBodyParserError(err: unknown): err is { status: number; type: string } {
    return (
        typeof err === "object" &&
        err !== null &&
        "type" in err &&
        "status" in err &&
        typeof (err as { status: unknown }).status === "number" &&
        (err as { status: number }).status >= 400 &&
        (err as { status: number }).status < 500
    );
}
