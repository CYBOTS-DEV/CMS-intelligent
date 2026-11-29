import { useCallback, useEffect, useState } from "react";
import type { PlatformHealth } from "../model/types";
import { useDependencies } from "./dependencies";
import { notify } from "./notify";

type HealthState =
    | { status: "loading" }
    | { status: "ready"; health: PlatformHealth; checkedAt: Date }
    | { status: "error"; message: string };

/** Presenter de l'état des services (données réelles issues de l'API Gateway). */
export function useHealthPresenter() {
    const { health } = useDependencies();
    const [state, setState] = useState<HealthState>({ status: "loading" });

    const load = useCallback(
        async (signal?: AbortSignal) => {
            const result = await health.getPlatformHealth(signal);
            return { status: "ready", health: result, checkedAt: new Date() } as const;
        },
        [health],
    );

    useEffect(() => {
        const controller = new AbortController();
        load(controller.signal)
            .then(setState)
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                setState({ status: "error", message: error instanceof Error ? error.message : "Erreur inconnue." });
            });
        return () => controller.abort();
    }, [load]);

    const refresh = async () => {
        setState({ status: "loading" });
        try {
            const next = await load();
            setState(next);
            if (next.health.status === "ok") notify.success("Tous les services répondent.");
            else notify.error("Certains services ne répondent pas.");
        } catch (error) {
            setState({ status: "error", message: error instanceof Error ? error.message : "Erreur inconnue." });
            notify.error("Impossible de vérifier l'état des services.", error);
        }
    };

    return { state, refresh };
}