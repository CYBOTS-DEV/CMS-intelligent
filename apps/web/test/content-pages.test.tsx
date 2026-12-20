import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiError } from "../src/model/api-error";
import { ADMIN, EDITOR, FakeAiParserModel, FakeAuthModel, FakeContentModel, SAMPLE_RESULT, USER, renderApp } from "./helpers";

async function createFromAnalysis(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("HTML à analyser"), "<main><h1>Bonjour</h1></main>");
    await user.click(screen.getByRole("button", { name: "Analyser" }));
    await user.click(await screen.findByRole("button", { name: "Créer un contenu à partir de cette analyse" }));
}

describe("Parcours des contenus", () => {
    it("crée depuis une analyse, recharge le contenu et sauvegarde une nouvelle version", async () => {
        const user = userEvent.setup();
        const content = new FakeContentModel();
        content.sites = [{
            id: "0123456789abcdef01234567",
            name: "Site de test",
            slug: "site-de-test",
            isActive: true,
            apiKeyActive: true,
            createdAt: "2026-12-20T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
        }];
        renderApp("/analyse-ia", { auth: new FakeAuthModel(EDITOR), content });

        await createFromAnalysis(user);
        expect(await screen.findByRole("heading", { name: "Créer un contenu" })).toBeInTheDocument();
        expect(screen.getByLabelText("Titre du contenu")).toHaveValue("Démo fictive");
        await screen.findByRole("option", { name: "Site de test" });
        await user.selectOptions(screen.getByLabelText("Site consommateur"), content.sites[0]!.id);
        await user.click(screen.getByRole("button", { name: "Créer le contenu" }));

        expect(await screen.findByRole("heading", { name: "Modifier le contenu" })).toBeInTheDocument();
        expect(content.createCalls).toHaveLength(1);
        expect(content.createCalls[0]).toMatchObject({
            title: "Démo fictive",
            siteId: content.sites[0]!.id,
            contentType: "page",
            jsonSchema: SAMPLE_RESULT.jsonSchema,
            data: SAMPLE_RESULT.defaults,
        });

        const contentTitle = screen.getByLabelText("Titre du contenu");
        await user.clear(contentTitle);
        expect(contentTitle).toHaveValue("");
        fireEvent.change(screen.getByLabelText("Titre du contenu"), { target: { value: "Accueil modifié" } });
        expect(screen.getByLabelText("Titre du contenu")).toHaveValue("Accueil modifié");
        await user.tab();
        fireEvent.input(screen.getByDisplayValue("<b>Titre fictif</b>"), { target: { value: "Titre modifié" } });
        await user.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));

        expect(await screen.findByText(/Version 2 enregistrée/)).toBeInTheDocument();
        expect(content.updateCalls).toHaveLength(1);
        expect(content.updateCalls[0]).toMatchObject({
            id: "content-1",
            input: {
                title: "Accueil modifié",
                siteId: content.sites[0]!.id,
                contentType: "page",
                expectedVersion: 1,
                data: { hero: { title: "Titre modifié" } },
            },
        });
        await user.click(screen.getByRole("button", { name: "Publier la version enregistrée" }));
        expect(await screen.findByText(/Statut : publié/)).toBeInTheDocument();
        expect(content.publishCalls).toEqual([{ id: "content-1", expectedVersion: 2 }]);

        await user.click(screen.getByRole("link", { name: /Retour aux contenus/ }));
        expect(await screen.findByRole("heading", { name: "Contenus" })).toBeInTheDocument();
        expect(await screen.findByText("Accueil modifié")).toBeInTheDocument();
    });

    it("charge un contenu existant pour l’éditer", async () => {
        const existing = {
            id: "0123456789abcdef01234567",
            ownerId: "editor-1",
            title: "Contenu existant",
            siteName: "Site test",
            contentType: "page",
            status: "draft" as const,
            jsonSchema: SAMPLE_RESULT.jsonSchema,
            data: SAMPLE_RESULT.defaults,
            version: 4,
            createdAt: "2026-12-19T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
        };
        const content = new FakeContentModel([existing]);
        renderApp(`/contenus/${existing.id}`, { auth: new FakeAuthModel(ADMIN), content });

        expect(await screen.findByRole("heading", { name: "Modifier le contenu" })).toBeInTheDocument();
        expect(screen.getByLabelText("Titre du contenu")).toHaveValue("Contenu existant");
        expect(screen.getByRole("button", { name: "Enregistrer les modifications" })).toBeInTheDocument();
    });

    it("affiche les erreurs du serveur sans perdre le formulaire", async () => {
        const user = userEvent.setup();
        const content = new FakeContentModel();
        content.saveError = new ApiError(500, "CONTENT_SAVE_FAILED", "La sauvegarde a échoué.");
        renderApp("/analyse-ia", { auth: new FakeAuthModel(EDITOR), content, aiParser: new FakeAiParserModel() });

        await createFromAnalysis(user);
        await user.click(await screen.findByRole("button", { name: "Créer le contenu" }));

        expect(await screen.findByText("L’enregistrement du contenu a échoué.")).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Créer un contenu" })).toBeInTheDocument();
    });

    it("bloque le rôle user côté interface avant tout accès au modèle Content", async () => {
        const content = new FakeContentModel();
        renderApp("/contenus", { auth: new FakeAuthModel(USER), content });

        expect(await screen.findByRole("heading", { name: "Page introuvable" })).toBeInTheDocument();
        expect(content.contents).toHaveLength(0);
    });

    it("affiche les contenus de l’éditeur sans modifier leur texte", async () => {
        const existing = {
            id: "0123456789abcdef01234567",
            ownerId: EDITOR.id,
            title: "<b>Texte brut</b>",
            contentType: "page",
            status: "draft" as const,
            jsonSchema: SAMPLE_RESULT.jsonSchema,
            data: SAMPLE_RESULT.defaults,
            version: 1,
            createdAt: "2026-12-20T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
        };
        const { container } = renderApp("/contenus", {
            auth: new FakeAuthModel(EDITOR),
            content: new FakeContentModel([existing]),
        });

        expect(await screen.findByText("<b>Texte brut</b>")).toBeInTheDocument();
        expect(container.querySelector("b")).toBeNull();
    });
});
