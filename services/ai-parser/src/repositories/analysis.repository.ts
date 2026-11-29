import type { ParseResult } from "../domain/contract.js";
import { LIMITS } from "../domain/limits.js";

export interface StoredAnalysis {
    ownerId: string;
    result: ParseResult;
}

/**
 * Port de persistance des analyses (pattern Repository). Le service ne dépend que de cette interface :
 * une implémentation MongoDB pourra être ajoutée sans modifier la logique d'analyse.
 * Le HTML analysé et la réponse brute du LLM ne sont PAS stockés (seulement le résultat validé + empreinte SHA-256).
 */
export interface AnalysisRepository {
    save(analysis: StoredAnalysis): Promise<void>;
    findById(analysisId: string): Promise<StoredAnalysis | null>;
}

/**
 * Implémentation EN MÉMOIRE, volatile (perdue au redémarrage) et bornée (les plus anciennes sont évincées).
 * Elle ne vérifie pas le comportement d'une vraie base MongoDB (index, persistance, concurrence).
 */
export class InMemoryAnalysisRepository implements AnalysisRepository {
    private readonly items = new Map<string, StoredAnalysis>();

    constructor(private readonly capacity: number = LIMITS.maxStoredAnalyses) {}

    async save(analysis: StoredAnalysis): Promise<void> {
        this.items.delete(analysis.result.analysisId);
        this.items.set(analysis.result.analysisId, structuredClone(analysis));
        while (this.items.size > this.capacity) {
            const oldest = this.items.keys().next().value;
            if (oldest === undefined) break;
            this.items.delete(oldest);
        }
    }

    async findById(analysisId: string): Promise<StoredAnalysis | null> {
        const found = this.items.get(analysisId);
        return found ? structuredClone(found) : null;
    }
}
