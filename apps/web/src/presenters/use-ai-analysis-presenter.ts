import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalyzerCapabilities, ParseResult } from "../model/ai-parser.model";
import { errorMessage } from "../model/api-error";
import { useDependencies } from "./dependencies";
import { notify } from "./notify";

export type AnalysisState =
    | { status: "idle" }
    | { status: "running" }
    | { status: "done"; result: ParseResult }
    | { status: "error"; message: string };

/** Taille maximale d'un fichier .html lu dans le navigateur (garde-fou avant l'envoi). */
const MAX_FILE_BYTES = 2_000_000;

/**
 * Presenter de l'analyse IA : gère la saisie (HTML collé ou fichier), l'appel au modèle,
 * l'état de la requête et les toasts. La vue ne connaît que cette interface.
 */
export function useAiAnalysisPresenter() {
    const { aiParser } = useDependencies();
    const [html, setHtml] = useState("");
    const [siteName, setSiteName] = useState("");
    const [capabilities, setCapabilities] = useState<AnalyzerCapabilities | null>(null);
    const [state, setState] = useState<AnalysisState>({ status: "idle" });
    const inFlight = useRef<AbortController | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        aiParser
            .getCapabilities(controller.signal)
            .then(setCapabilities)
            .catch(() => {
                // Non bloquant : les limites restent appliquées par le service.
            });
        return () => {
            controller.abort();
            inFlight.current?.abort();
        };
    }, [aiParser]);

    const maxChars = capabilities?.maxHtmlChars;
    const tooLong = maxChars !== undefined && html.length > maxChars;
    const canAnalyze = html.trim().length > 0 && !tooLong && state.status !== "running";

    const loadFile = useCallback(async (file: File) => {
        if (file.size > MAX_FILE_BYTES) {
            notify.error("Fichier trop volumineux.");
            return;
        }
        if (!/\.html?$/i.test(file.name)) {
            notify.error("Seuls les fichiers .html sont acceptés.");
            return;
        }
        setHtml(await file.text());
    }, []);

    const analyze = async () => {
        if (!canAnalyze) return;
        inFlight.current?.abort();
        const controller = new AbortController();
        inFlight.current = controller;
        setState({ status: "running" });
        try {
            const name = siteName.trim();
            const result = await aiParser.analyze({ html, ...(name ? { siteName: name } : {}) }, controller.signal);
            setState({ status: "done", result });
            if (result.status === "complete") {
                notify.success("Analyse terminée.", `${result.stats.sections} section(s), ${result.stats.fields} champ(s) détectés.`);
            } else {
                notify.success("Analyse terminée avec des avertissements.", `${result.warnings.length} avertissement(s) à vérifier.`);
            }
        } catch (error) {
            if (controller.signal.aborted) return;
            setState({ status: "error", message: errorMessage(error) });
            notify.error("L'analyse a échoué.", error);
        } finally {
            if (inFlight.current === controller) inFlight.current = null;
        }
    };

    return { html, setHtml, siteName, setSiteName, capabilities, maxChars, tooLong, canAnalyze, state, loadFile, analyze };
}
