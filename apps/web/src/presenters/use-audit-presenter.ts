import { useEffect, useState } from "react";
import { errorMessage } from "../model/api-error";
import { useDependencies } from "./dependencies";
import type { AuditEvent } from "../model/audit.model";
import { notify } from "./notify";

type AuditState =
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; events: AuditEvent[]; page: number; pages: number; total: number };

export function useAuditPresenter() {
    const { audit } = useDependencies();
    const [page, setPage] = useState(1);
    const [reloadId, setReloadId] = useState(0);
    const [state, setState] = useState<AuditState>({ status: "loading" });

    useEffect(() => {
        let current = true;
        audit.list(page, 25)
            .then((result) => {
                if (!current) return;
                setState({
                    status: "ready",
                    events: result.events,
                    page: result.pagination.page,
                    pages: result.pagination.pages,
                    total: result.pagination.total,
                });
            })
            .catch((error: unknown) => {
                if (!current) return;
                setState({ status: "error", message: errorMessage(error) });
                notify.error("Le chargement du journal d’audit a échoué.", error);
            });
        return () => {
            current = false;
        };
    }, [audit, page, reloadId]);

    const reload = () => {
        setState({ status: "loading" });
        setReloadId((current) => current + 1);
    };
    return { state, reload, setPage };
}
