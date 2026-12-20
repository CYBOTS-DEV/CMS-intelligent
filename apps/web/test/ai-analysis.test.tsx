import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiClient } from "../src/model/api-client";
import { ApiError } from "../src/model/api-error";
import { HttpAiParserModel } from "../src/model/ai-parser.model";
import { ADMIN, EDITOR, FakeAiParserModel, FakeAuthModel, renderApp, SAMPLE_RESULT } from "./helpers";

const USER = { ...EDITOR, id: "u3", role: "user" as const };

describe("Page Analyse IA", () => {
    it("est accessible aux éditeurs depuis le menu", async () => {
        renderApp("/analyse-ia", { auth: new FakeAuthModel(EDITOR) });
        expect(await screen.findByRole("heading", { level: 1, name: "Analyse IA" })).toBeInTheDocument();
        expect(screen.queryByText(/Fonctionnalité prévue/)).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Analyser" })).toBeDisabled();
    });

    it("est refusée (côté interface) au rôle utilisateur", async () => {
        renderApp("/analyse-ia", { auth: new FakeAuthModel(USER) });
        expect(await screen.findByRole("heading", { name: "Page introuvable" })).toBeInTheDocument();
    });

    it("analyse le HTML saisi, affiche sections, champs et JSON Schema, puis un toast de succès", async () => {
        const user = userEvent.setup();
        const aiParser = new FakeAiParserModel();
        renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN), aiParser });

        await user.type(await screen.findByLabelText("Nom du site (facultatif)"), "Démo");
        await user.type(screen.getByLabelText("HTML à analyser"), "<h1>Bonjour</h1>");
        await user.click(screen.getByRole("button", { name: "Analyser" }));

        expect(await screen.findByRole("heading", { name: "Résultat de l'analyse" })).toBeInTheDocument();
        expect(aiParser.calls).toEqual([{ html: "<h1>Bonjour</h1>", siteName: "Démo" }]);
        expect(screen.getByText("Complète")).toBeInTheDocument();
        expect(screen.getByText("Témoignages")).toBeInTheDocument();
        expect(screen.getByText(/Citation \(Texte long\)/)).toBeInTheDocument();
        expect(await screen.findByText("Analyse terminée.")).toBeInTheDocument();
        expect(screen.getByText(/JSON Schema généré/)).toBeInTheDocument();
    });

    it("affiche les valeurs détectées comme du texte, sans HTML ni chargement d'image", async () => {
        const user = userEvent.setup();
        const { container } = renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN) });
        await user.type(await screen.findByLabelText("HTML à analyser"), "<p>x</p>");
        await user.click(screen.getByRole("button", { name: "Analyser" }));

        expect(await screen.findByText(/Valeur détectée : <b>Titre fictif<\/b>/)).toBeInTheDocument();
        const results = screen.getByRole("heading", { name: "Résultat de l'analyse" }).closest("section")!;
        expect(within(results).queryByText("Titre fictif", { selector: "b" })).not.toBeInTheDocument();
        expect(container.querySelector("img")).toBeNull();
    });

    it("n'interprète pas les balises hostiles provenant des résultats", async () => {
        const user = userEvent.setup();
        const hostileLabel = '<img src=x onerror="alert(1)">';
        const hostileValue = "<script>alert(1)</script>";
        const result = structuredClone(SAMPLE_RESULT);
        result.sections[0]!.fields[0]!.label = hostileLabel;
        result.defaults.hero!.title = hostileValue;
        const { container } = renderApp("/analyse-ia", {
            auth: new FakeAuthModel(ADMIN),
            aiParser: new FakeAiParserModel(result),
        });

        await user.type(await screen.findByLabelText("HTML à analyser"), "<p>x</p>");
        await user.click(screen.getByRole("button", { name: "Analyser" }));

        expect(await screen.findByText(hostileLabel)).toBeInTheDocument();
        expect(screen.getByText(`Valeur détectée : ${hostileValue}`)).toBeInTheDocument();
        expect(container.querySelector("img, script")).toBeNull();
    });

    it("signale une analyse partielle et liste les avertissements", async () => {
        const user = userEvent.setup();
        const aiParser = new FakeAiParserModel({
            ...SAMPLE_RESULT,
            status: "partial",
            warnings: [{ code: "FIELD_TYPE_MISMATCH", message: "URL non sûre ignorée." }],
        });
        renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN), aiParser });
        await user.type(await screen.findByLabelText("HTML à analyser"), "<p>x</p>");
        await user.click(screen.getByRole("button", { name: "Analyser" }));

        expect(await screen.findByText("Partielle")).toBeInTheDocument();
        expect(screen.getByText(/URL non sûre ignorée/)).toBeInTheDocument();
        expect(await screen.findByText("Analyse terminée avec des avertissements.")).toBeInTheDocument();
    });

    it("affiche l'erreur de l'API et un toast d'erreur", async () => {
        const user = userEvent.setup();
        const aiParser = new FakeAiParserModel(new ApiError(422, "NO_EDITABLE_CONTENT", "Aucun contenu éditable détecté."));
        renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN), aiParser });
        await user.type(await screen.findByLabelText("HTML à analyser"), "<div></div>");
        await user.click(screen.getByRole("button", { name: "Analyser" }));

        expect(await screen.findByText("L'analyse a échoué.")).toBeInTheDocument();
        expect(screen.getAllByText("Aucun contenu éditable détecté.").length).toBeGreaterThan(0);
    });

    it("bloque l'envoi au-delà de la limite annoncée par le service", async () => {
        const user = userEvent.setup();
        const aiParser = new FakeAiParserModel();
        aiParser.capabilities = { ...aiParser.capabilities, maxHtmlChars: 5 };
        renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN), aiParser });
        const textarea = await screen.findByLabelText("HTML à analyser");
        expect(await screen.findByText(/sur 5 autorisés/)).toBeInTheDocument();
        await user.type(textarea, "<p>trop long</p>");
        expect(screen.getByText(/limite dépassée/)).toBeInTheDocument();
        expect(textarea).toHaveAttribute("aria-invalid", "true");
        expect(screen.getByRole("button", { name: "Analyser" })).toBeDisabled();
    });

    it("charge un fichier .html et refuse les autres extensions", async () => {
        const user = userEvent.setup({ applyAccept: false });
        renderApp("/analyse-ia", { auth: new FakeAuthModel(ADMIN) });
        const input = await screen.findByLabelText("Fichier HTML à analyser");

        await user.upload(input, new File(["<h1>Fichier</h1>"], "page.html", { type: "text/html" }));
        expect(await screen.findByDisplayValue("<h1>Fichier</h1>")).toBeInTheDocument();

        await user.upload(input, new File(["x"], "script.js", { type: "text/javascript" }));
        expect(await screen.findByText("Seuls les fichiers .html sont acceptés.")).toBeInTheDocument();
    });
});

describe("HttpAiParserModel", () => {
    it("appelle la gateway avec le JWT et le jeton CSRF", async () => {
        const calls: { url: string; init: RequestInit }[] = [];
        const api = new ApiClient({
            fetch: async (url, init) => {
                calls.push({ url, init });
                return new Response(JSON.stringify(SAMPLE_RESULT), { status: 201 });
            },
            readCookie: () => "csrf-test",
        });
        api.setAccessToken("jeton-test");
        const result = await new HttpAiParserModel(api).analyze({ html: "<p>x</p>" });

        expect(result.analysisId).toBe(SAMPLE_RESULT.analysisId);
        expect(calls[0]?.url).toBe("/api/ai/analyses");
        expect(calls[0]?.init.method).toBe("POST");
        const headers = calls[0]?.init.headers as Record<string, string>;
        expect(headers.Authorization).toBe("Bearer jeton-test");
        expect(headers["X-CSRF-Token"]).toBe("csrf-test");
        expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ html: "<p>x</p>" });
    });
});
