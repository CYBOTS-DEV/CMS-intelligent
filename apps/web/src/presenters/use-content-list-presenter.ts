import { useEffect, useState } from "react";
import type { Content } from "../model/content.model";
import { errorMessage } from "../model/api-error";
import { useDependencies } from "./dependencies";
import { notify } from "./notify";

type ContentListState =
    | { status: "loading" }
    | { status: "ready"; contents: Content[] }
    | { status: "error"; message: string };

export function useContentListPresenter() {
    const { content } = useDependencies();
    const [state, setState] = useState<ContentListState>({ status: "loading" });
    const [reloadId, setReloadId] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        content
            .list(controller.signal)
            .then((contents) => {
                if (!controller.signal.aborted) setState({ status: "ready", contents });
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                setState({ status: "error", message: errorMessage(error) });
                notify.error("Le chargement des contenus a échoué.", error);
            });
        return () => controller.abort();
    }, [content, reloadId]);

    const reload = () => {
        setState({ status: "loading" });
        setReloadId((current) => current + 1);
    };
    return { state, reload };
}
