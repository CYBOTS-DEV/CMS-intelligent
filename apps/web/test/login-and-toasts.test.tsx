import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ADMIN, FakeAuthModel, FakeHealthModel, renderApp } from "./helpers";

const accounts = { "alice@example.test": { password: "mot-de-passe-de-test", user: ADMIN } };

describe("Connexion et toasts", () => {
    it("valide les champs côté client avec des messages associés", async () => {
        const user = userEvent.setup();
        renderApp("/connexion");
        await user.click(await screen.findByRole("button", { name: "Se connecter" }));
        const email = screen.getByLabelText("Adresse e-mail");
        expect(email).toHaveAttribute("aria-invalid", "true");
        expect(email).toHaveAccessibleDescription("Saisissez une adresse e-mail valide.");
        expect(screen.getByLabelText("Mot de passe")).toHaveAccessibleDescription("Le mot de passe est obligatoire.");
    });

    it("connecte l'utilisateur, affiche un toast de succès et ouvre le tableau de bord", async () => {
        const user = userEvent.setup();
        renderApp("/connexion", { auth: new FakeAuthModel(null, accounts) });
        await user.type(await screen.findByLabelText("Adresse e-mail"), "alice@example.test");
        await user.type(screen.getByLabelText("Mot de passe"), "mot-de-passe-de-test");
        await user.click(screen.getByRole("button", { name: "Se connecter" }));
        expect(await screen.findByText("Connexion réussie")).toBeInTheDocument();
        expect(await screen.findByRole("heading", { name: "Bonjour Alice Martin" })).toBeInTheDocument();
    });

    it("affiche une erreur et un toast d'erreur si les identifiants sont refusés", async () => {
        const user = userEvent.setup();
        renderApp("/connexion", { auth: new FakeAuthModel(null, accounts) });
        await user.type(await screen.findByLabelText("Adresse e-mail"), "alice@example.test");
        await user.type(screen.getByLabelText("Mot de passe"), "mauvais");
        await user.click(screen.getByRole("button", { name: "Se connecter" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Identifiants invalides.");
        expect(await screen.findByText("Connexion impossible")).toBeInTheDocument();
        expect(screen.getByLabelText("Mot de passe")).toHaveValue("");
    });

    it("affiche un toast d'erreur quand la vérification des services échoue", async () => {
        const user = userEvent.setup();
        const health = new FakeHealthModel(new Error("Gateway arrêtée"));
        renderApp("/", { auth: new FakeAuthModel(ADMIN), health });
        await user.click(await screen.findByRole("button", { name: "Actualiser" }));
        expect(await screen.findByText("Impossible de vérifier l'état des services.")).toBeInTheDocument();
    });

    it("déconnecte avec un toast de succès", async () => {
        const user = userEvent.setup();
        renderApp("/", { auth: new FakeAuthModel(ADMIN) });
        await user.click(await screen.findByRole("button", { name: "Se déconnecter" }));
        expect(await screen.findByText("Vous êtes déconnecté.")).toBeInTheDocument();
        expect(await screen.findByRole("heading", { name: "Connexion au CMS" })).toBeInTheDocument();
    });
});