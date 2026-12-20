import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DynamicContentForm } from "../src/views/components/dynamic-content-form";

const SCHEMA: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
        hero: {
            type: "object",
            title: "Accueil",
            "x-cms-section": "hero",
            required: ["title", "description", "link", "image", "items"],
            additionalProperties: false,
            properties: {
                title: { type: "string", minLength: 1, maxLength: 50, title: '<img src=x onerror="alert(1)">', "x-cms-field": "text" },
                description: {
                    type: "string",
                    maxLength: 100,
                    title: "Description",
                    default: "Valeur par défaut",
                    "x-cms-field": "longText",
                },
                link: {
                    type: "string",
                    minLength: 1,
                    maxLength: 2048,
                    pattern: "^(?:https?:\\/\\/[^\\s]+|\\/[^\\/][^\\s]*)$",
                    title: "Lien",
                    "x-cms-field": "url",
                },
                image: {
                    type: "object",
                    title: "Visuel",
                    "x-cms-field": "image",
                    required: ["src", "alt"],
                    additionalProperties: false,
                    properties: {
                        src: {
                            type: "string",
                            minLength: 1,
                            maxLength: 2048,
                            pattern: "^(?:https?:\\/\\/[^\\s]+|\\/[^\\/][^\\s]*)$",
                        },
                        alt: { type: "string", maxLength: 300 },
                    },
                },
                items: {
                    type: "array",
                    title: "Témoignages",
                    "x-cms-field": "list",
                    maxItems: 2,
                    items: {
                        type: "object",
                        required: ["quote"],
                        additionalProperties: false,
                        properties: {
                            quote: { type: "string", maxLength: 100, title: "Citation", "x-cms-field": "longText" },
                        },
                    },
                },
                optionalNote: { type: "string", minLength: 1, title: "Note facultative", "x-cms-field": "text" },
            },
        },
    },
    required: ["hero"],
    additionalProperties: false,
};

const INITIAL_DATA = {
    hero: {
        title: "<b>Texte non fiable</b>",
        link: "/contact",
        image: { src: "/hero.png", alt: "Illustration" },
        items: [{ quote: "Premier avis" }],
    },
};

describe("DynamicContentForm", () => {
    it("génère les champs, applique les valeurs initiales et affiche les chaînes comme texte", () => {
        const { container } = render(
            <DynamicContentForm jsonSchema={SCHEMA} initialData={INITIAL_DATA} submitLabel="Enregistrer" onSubmit={() => {}} />,
        );

        expect(screen.getByDisplayValue("<b>Texte non fiable</b>")).toBeInTheDocument();
        expect(screen.getByLabelText(/Description/)).toHaveValue("Valeur par défaut");
        expect(screen.getByLabelText(/Lien/)).toHaveValue("/contact");
        expect(screen.getByLabelText(/Visuel — URL/)).toHaveValue("/hero.png");
        expect(screen.getByLabelText(/Visuel — texte alternatif/)).toHaveValue("Illustration");
        expect(screen.getByLabelText(/Citation/)).toHaveValue("Premier avis");
        expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
        expect(container.querySelector("img")).toBeNull();
    });

    it("valide les champs requis et rejette les URL dangereuses avant l'envoi", async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();
        render(
            <DynamicContentForm
                jsonSchema={SCHEMA}
                initialData={{ hero: { title: "", link: "javascript:alert(1)", image: { src: "/safe.png", alt: "" }, items: [] } }}
                submitLabel="Enregistrer"
                onSubmit={onSubmit}
            />,
        );

        await user.click(screen.getByRole("button", { name: "Enregistrer" }));

        expect(await screen.findByText("La valeur est trop courte.")).toBeInTheDocument();
        expect(screen.getByText("Cette URL ou valeur ne respecte pas le format autorisé.")).toBeInTheDocument();
        expect(screen.getByText("Corrigez les champs signalés avant d’enregistrer.")).toBeInTheDocument();
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it("ajoute et retire des éléments de liste et omet un champ facultatif vidé", async () => {
        const user = userEvent.setup();
        const onSubmit = vi.fn();
        render(
            <DynamicContentForm jsonSchema={SCHEMA} initialData={INITIAL_DATA} submitLabel="Enregistrer" onSubmit={onSubmit} />,
        );

        await user.click(screen.getByRole("button", { name: "Ajouter un élément à Témoignages" }));
        expect(screen.getAllByLabelText(/Citation/)).toHaveLength(2);
        expect(screen.getByRole("button", { name: "Ajouter un élément à Témoignages" })).toBeDisabled();
        await user.click(screen.getByRole("button", { name: "Supprimer l’élément 2" }));

        const optional = screen.getByLabelText(/Note facultative/);
        fireEvent.change(optional, { target: { value: "Brouillon" } });
        await user.clear(optional);
        await user.click(screen.getByRole("button", { name: "Enregistrer" }));

        expect(onSubmit).toHaveBeenCalledOnce();
        expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty("hero.optionalNote");
        const testimonials = screen.getByRole("group", { name: /Témoignages/ });
        expect(within(testimonials).getAllByRole("group", { name: /Élément/ })).toHaveLength(1);
    });

    it("remplace la source de l’image par la référence renvoyée après upload", async () => {
        const upload = vi.fn().mockResolvedValue("/api/content/public/v1/media/00000000-0000-4000-8000-000000000001");
        const onSubmit = vi.fn();
        render(
            <DynamicContentForm
                jsonSchema={SCHEMA}
                initialData={INITIAL_DATA}
                submitLabel="Enregistrer"
                onSubmit={onSubmit}
                onUploadImage={upload}
            />,
        );

        const file = new File(["png"], "photo.png", { type: "image/png" });
        fireEvent.change(screen.getByLabelText("Téléverser une image"), { target: { files: [file] } });

        await waitFor(() => expect(upload).toHaveBeenCalledWith(file));
        expect(screen.getByLabelText(/Visuel — URL/)).toHaveValue(
            "/api/content/public/v1/media/00000000-0000-4000-8000-000000000001",
        );
        await userEvent.setup().click(screen.getByRole("button", { name: "Enregistrer" }));
        expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
            hero: { image: { src: "/api/content/public/v1/media/00000000-0000-4000-8000-000000000001" } },
        });
    });
});
