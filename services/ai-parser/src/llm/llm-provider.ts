/**
 * Abstraction d'un fournisseur LLM (principe d'inversion des dépendances) :
 * le service d'analyse ne connaît que cette interface ; l'implémentation est injectée.
 */
export interface LlmRequest {
    system: string;
    user: string;
    maxOutputTokens: number;
    signal?: AbortSignal;
}

export interface LlmResponse {
    /** Texte brut renvoyé par le modèle : donnée NON fiable, validée ensuite par LlmResponseParser. */
    text: string;
    model: string;
}

export interface LlmProvider {
    readonly name: string;
    complete(request: LlmRequest): Promise<LlmResponse>;
}
