import { AppError } from "@cms-intelligent/shared";

/** La réponse du LLM ne respecte pas le contrat attendu : jamais présentée comme un succès. */
export class AiResponseInvalidError extends AppError {
    constructor(message = "La réponse du moteur d'analyse IA est invalide.", details?: unknown) {
        super(502, "AI_RESPONSE_INVALID", message, details);
    }
}

export class AiProviderError extends AppError {
    constructor(message = "Le fournisseur d'IA a renvoyé une erreur.") {
        super(502, "AI_PROVIDER_ERROR", message);
    }
}

export class AiTimeoutError extends AppError {
    constructor(message = "Le fournisseur d'IA n'a pas répondu dans le délai imparti.") {
        super(504, "AI_TIMEOUT", message);
    }
}

/** Le HTML ne contient aucun élément exploitable ou aucune zone éditable valide n'a été retenue. */
export class NoEditableContentError extends AppError {
    constructor(message: string, details?: unknown) {
        super(422, "NO_EDITABLE_CONTENT", message, details);
    }
}
