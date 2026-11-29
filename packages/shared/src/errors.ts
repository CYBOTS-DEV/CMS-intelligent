/**
 * Erreurs applicatives typées : le code HTTP et un code machine stable
 * remplacent la détection d'erreurs par comparaison de messages.
 */
export class AppError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details?: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = new.target.name;
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export class ValidationError extends AppError {
    constructor(details: unknown, message = "Données invalides.") {
        super(400, "VALIDATION_ERROR", message, details);
    }
}

export class UnauthorizedError extends AppError {
    constructor(message = "Authentification requise.", code = "UNAUTHORIZED") {
        super(401, code, message);
    }
}

export class ForbiddenError extends AppError {
    constructor(message = "Accès interdit : permissions insuffisantes.", code = "FORBIDDEN") {
        super(403, code, message);
    }
}

export class NotFoundError extends AppError {
    constructor(message = "Ressource introuvable.") {
        super(404, "NOT_FOUND", message);
    }
}

export class ConflictError extends AppError {
    constructor(message: string, code = "CONFLICT") {
        super(409, code, message);
    }
}
