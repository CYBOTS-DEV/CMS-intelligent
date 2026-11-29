import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ADMIN, EDITOR, FakeAuthModel, FakeHealthModel, renderApp } from "./helpers";

describe("Coquille de l'application", () => {
    it("redirige vers la connexion sans session", async () => {
        renderApp("/");
        expect(await screen.findByRole("heading", { name: "Connexion au CMS" })).toBeInTheDocument();
    });

    it("place le menu principal à droite, après le contenu, avec un seul <main>", async () => {
        const { container } = renderApp("/", { auth: new FakeAuthModel(ADMIN) });
        const menu = await screen.findByRole("complementary", { name: "Menu principal" });
        const main = screen.getByRole("main");
        expect(container.querySelectorAll("main")).toHaveLength(1);
        expect(menu).toHaveAttribute("data-position", "right");
        // Ordre du DOM = ordre visuel (flex-row) : le menu suit le contenu, donc à droite.
        expect(main.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(menu.parentElement?.lastElementChild).toBe(menu);
    });

    it("affiche le menu pour tous les rôles, filtré selon le rôle", async () => {
        renderApp("/", { auth: new FakeAuthModel(EDITOR) });
        const nav = await screen.findByRole("navigation", { name: "Navigation principale" });
        expect(within(nav).getByRole("link", { name: /Tableau de bord/ })).toHaveAttribute("aria-current", "page");
        expect(within(nav).getByRole("link", { name: /Contenus/ })).toBeInTheDocument();
        expect(within(nav).getByRole("link", { name: /Analyse IA/ })).toBeInTheDocument();
        expect(within(nav).queryByRole("link", { name: /Journal d'audit/ })).not.toBeInTheDocument();
    });

    it("identifie clairement les pages non développées, sans données", async () => {
        renderApp("/contenus", { auth: new FakeAuthModel(ADMIN) });
        expect(await screen.findByRole("heading", { name: "Contenus" })).toBeInTheDocument();
        expect(screen.getByText(/Fonctionnalité prévue/)).toBeInTheDocument();
        expect(screen.getByText(/aucune donnée n'y est affichée/)).toBeInTheDocument();
    });

    it("refuse l'accès d'interface à une page réservée à un autre rôle", async () => {
        renderApp("/audit", { auth: new FakeAuthModel(EDITOR) });
        expect(await screen.findByRole("heading", { name: "Page introuvable" })).toBeInTheDocument();
    });

    it("affiche l'état réel des services renvoyé par la gateway", async () => {
        const health = new FakeHealthModel({ status: "degraded", services: { auth: "up", "ai-parser": "down", content: "up" } });
        renderApp("/", { auth: new FakeAuthModel(ADMIN), health });
        expect(await screen.findByText("AiParserService")).toBeInTheDocument();
        expect(screen.getByText("Injoignable")).toBeInTheDocument();
    });

    it("ouvre le menu mobile dans un tiroir accessible au clavier", async () => {
        const user = userEvent.setup();
        renderApp("/", { auth: new FakeAuthModel(ADMIN) });
        await user.click(await screen.findByRole("button", { name: "Ouvrir le menu principal" }));
        const dialog = await screen.findByRole("dialog", { name: "Menu principal" });
        expect(within(dialog).getByRole("link", { name: /Journal d'audit/ })).toBeInTheDocument();
        await user.keyboard("{Escape}");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("propose des liens d'évitement vers le contenu et le menu", async () => {
        renderApp("/", { auth: new FakeAuthModel(ADMIN) });
        expect(await screen.findByRole("link", { name: "Aller au contenu" })).toHaveAttribute("href", "#contenu");
        expect(screen.getByRole("link", { name: "Aller au menu principal" })).toHaveAttribute("href", "#menu-principal");
    });
});