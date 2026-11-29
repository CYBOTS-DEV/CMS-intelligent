/** Limites fixes du parser (les limites configurables sont dans config/env.ts). */
export const LIMITS = {
    /** Éléments HTML conservés dans l'arborescence ; au-delà, l'extraction s'arrête avec un avertissement. */
    maxElements: 5000,
    /** Profondeur maximale explorée dans le DOM. */
    maxDepth: 64,
    /** Taille maximale de l'arborescence transmise au LLM (en caractères). */
    maxOutlineChars: 60_000,
    /** Troncature des textes et attributs dans l'arborescence transmise au LLM. */
    outlineTextChars: 160,
    outlineAttrChars: 160,
    /** Texte complet conservé par nœud pour les valeurs par défaut. */
    nodeTextChars: 10_000,
    /** Taille maximale de la réponse texte du LLM. */
    maxLlmResponseChars: 200_000,
    maxSections: 30,
    maxFieldsPerSection: 50,
    maxListItems: 100,
    maxItemFields: 20,
    /** Contraintes des champs du JSON Schema produit. */
    textMaxLength: 300,
    longTextMaxLength: 5000,
    urlMaxLength: 2048,
    altMaxLength: 300,
    labelMaxLength: 120,
    idMaxLength: 48,
    siteNameMaxLength: 120,
    /** Analyses conservées en mémoire (dépôt volatil). */
    maxStoredAnalyses: 100,
} as const;
