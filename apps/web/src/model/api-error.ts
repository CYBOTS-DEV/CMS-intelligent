/** Erreur normalisée renvoyée par l'API : `{ error: { code, message, details? } }`. */
export class ApiError extends Error {
    readonly status: number;
    readonly code: string;
    readonly details: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.details = details;
    }

    /** Erreurs de validation par champ (`details.fieldErrors`), si présentes. */
    get fieldErrors(): Record<string, string[]> {
        const details = this.details as { fieldErrors?: Record<string, string[]> } | undefined;
        return details?.fieldErrors ?? {};
    }
}

export const NETWORK_ERROR_CODE = "NETWORK_ERROR";

/** Message affichable à l'utilisateur pour n'importe quelle erreur. */
export function errorMessage(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    return "Une erreur inattendue est survenue.";
}