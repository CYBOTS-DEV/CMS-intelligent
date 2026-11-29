import { LIMITS } from "../domain/limits.js";
import { AiResponseInvalidError } from "../domain/errors.js";
import { type LlmAnalysis, LlmAnalysisSchema } from "../domain/contract.js";

const FENCE = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i;

/**
 * Validation STRUCTURELLE de la réponse du LLM : JSON strict, schéma Zod `.strict()`
 * (aucune clé inattendue), types de champs connus, références au bon format, tailles bornées.
 * Toute non-conformité rejette la réponse entière (502 AI_RESPONSE_INVALID) : un résultat
 * invalide n'est jamais présenté comme un succès.
 */
export class LlmResponseParser {
    parse(text: string): LlmAnalysis {
        if (text.length > LIMITS.maxLlmResponseChars) {
            throw new AiResponseInvalidError("La réponse du moteur d'analyse IA est trop volumineuse.");
        }
        const unfenced = FENCE.exec(text)?.[1] ?? text;
        let json: unknown;
        try {
            json = JSON.parse(unfenced);
        } catch {
            throw new AiResponseInvalidError("La réponse du moteur d'analyse IA n'est pas un JSON valide.");
        }
        const result = LlmAnalysisSchema.safeParse(json);
        if (!result.success) {
            // Seuls le chemin et le message sont renvoyés (jamais la valeur reçue), en nombre limité.
            const issues = result.error.issues.slice(0, 10).map((issue) => ({
                path: issue.path.map(String).join(".").slice(0, 200),
                message: issue.message.slice(0, 200),
            }));
            throw new AiResponseInvalidError("La réponse du moteur d'analyse IA ne respecte pas le format attendu.", { issues });
        }
        return result.data;
    }
}
