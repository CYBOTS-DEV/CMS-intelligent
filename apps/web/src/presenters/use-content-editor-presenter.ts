import { useCallback, useEffect, useState } from "react";
import type { Content, ContentSite, ContentSnapshot } from "../model/content.model";
import { errorMessage } from "../model/api-error";
import { useDependencies } from "./dependencies";
import { notify } from "./notify";

export type ContentDraft = ContentSnapshot;

export type ContentEditorState =
    | { status: "loading" }
    | { status: "ready"; routeId: string | undefined; content: Content | null; snapshot: ContentSnapshot }
    | { status: "error"; routeId: string | undefined; message: string };

export function useContentEditorPresenter(contentId: string | undefined, draft: ContentDraft | null) {
    const { content: model } = useDependencies();
    const [state, setState] = useState<ContentEditorState>(() =>
        contentId
            ? { status: "loading" }
            : draft
              ? { status: "ready", routeId: undefined, content: null, snapshot: draft }
              : { status: "error", routeId: undefined, message: "Aucune analyse à modifier. Lancez d’abord une analyse IA." },
    );
    const [saving, setSaving] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [sites, setSites] = useState<ContentSite[]>([]);
    const [sitesLoading, setSitesLoading] = useState(true);

    useEffect(() => {
        const controller = new AbortController();
        model
            .listSites(controller.signal)
            .then((loaded) => {
                if (!controller.signal.aborted) setSites(loaded.filter((site) => site.isActive));
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) {
                    notify.error("La liste des sites n’a pas pu être chargée.", error);
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) setSitesLoading(false);
            });
        return () => controller.abort();
    }, [model]);

    useEffect(() => {
        if (!contentId) return;
        const controller = new AbortController();
        model
            .get(contentId, controller.signal)
            .then((loaded) => {
                if (!controller.signal.aborted) {
                    setState({ status: "ready", routeId: contentId, content: loaded, snapshot: loaded });
                }
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) {
                    setState({ status: "error", routeId: contentId, message: errorMessage(error) });
                    notify.error("Le contenu n’a pas pu être chargé.", error);
                }
            });
        return () => controller.abort();
    }, [contentId, model]);

    const save = useCallback(async (snapshot: ContentSnapshot): Promise<Content | null> => {
        if (state.status !== "ready" || state.routeId !== contentId || saving) return null;
        setSaving(true);
        try {
            const saved = state.content
                ? await model.update(state.content.id, { ...snapshot, expectedVersion: state.content.version })
                : await model.create(snapshot);
            setState({ status: "ready", routeId: contentId, content: saved, snapshot: saved });
            notify.success(
                state.content ? "Contenu mis à jour." : "Contenu créé.",
                `Version ${saved.version} enregistrée.`,
            );
            return saved;
        } catch (error) {
            notify.error("L’enregistrement du contenu a échoué.", error);
            return null;
        } finally {
            setSaving(false);
        }
    }, [contentId, model, saving, state]);

    const publish = useCallback(async (): Promise<void> => {
        if (state.status !== "ready" || state.routeId !== contentId || !state.content || publishing) return;
        setPublishing(true);
        try {
            const published = await model.publish(state.content.id, state.content.version);
            setState({ ...state, content: published, snapshot: published });
            notify.success("Contenu publié.", `Version ${published.version} publiée.`);
        } catch (error) {
            notify.error("La publication du contenu a échoué.", error);
        } finally {
            setPublishing(false);
        }
    }, [contentId, model, publishing, state]);

    const unpublish = useCallback(async (): Promise<void> => {
        if (state.status !== "ready" || state.routeId !== contentId || !state.content || publishing) return;
        setPublishing(true);
        try {
            const unpublished = await model.unpublish(state.content.id);
            setState({ ...state, content: unpublished, snapshot: unpublished });
            notify.success("Contenu dépublié.");
        } catch (error) {
            notify.error("La dépublication du contenu a échoué.", error);
        } finally {
            setPublishing(false);
        }
    }, [contentId, model, publishing, state]);

    const uploadMedia = useCallback(async (siteId: string, file: File): Promise<string> => {
        try {
            const result = await model.uploadMedia(siteId, file);
            notify.success("Image téléversée.", "L’image est maintenant associée au site sélectionné.");
            return result.url;
        } catch (error) {
            notify.error("Le téléversement de l’image a échoué.", error);
            throw error;
        }
    }, [model]);

    const visibleState = state.status !== "loading" && state.routeId !== contentId ? { status: "loading" as const } : state;
    return { state: visibleState, saving, publishing, sites, sitesLoading, save, publish, unpublish, uploadMedia };
}
