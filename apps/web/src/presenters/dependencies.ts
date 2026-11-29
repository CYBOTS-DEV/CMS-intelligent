import { createContext, useContext } from "react";
import { HttpAiParserModel, type AiParserModel } from "../model/ai-parser.model";
import { ApiClient } from "../model/api-client";
import { HttpAuthModel, type AuthModel } from "../model/auth.model";
import { HttpHealthModel, type HealthModel } from "../model/health.model";

/** Conteneur d'injection de dépendances du front : les presenters ne connaissent que des interfaces. */
export interface Dependencies {
    api: ApiClient;
    auth: AuthModel;
    health: HealthModel;
    aiParser: AiParserModel;
}

/** Racine de composition : implémentations HTTP réelles. */
export function createDependencies(api = new ApiClient()): Dependencies {
    return { api, auth: new HttpAuthModel(api), health: new HttpHealthModel(api), aiParser: new HttpAiParserModel(api) };
}

export const DependenciesContext = createContext<Dependencies | null>(null);

export function useDependencies(): Dependencies {
    const deps = useContext(DependenciesContext);
    if (!deps) throw new Error("useDependencies doit être utilisé dans un DependenciesContext.");
    return deps;
}