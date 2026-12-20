import { useId, useRef } from "react";
import { useNavigate } from "react-router";
import { AlertTriangle, FileUp, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@cms-intelligent/ui";
import type { AnyFieldDescriptor, ParseResult, SectionDescriptor } from "../../model/ai-parser.model";
import { useAiAnalysisPresenter } from "../../presenters/use-ai-analysis-presenter";

const FIELD_TYPE_LABELS: Record<AnyFieldDescriptor["type"], string> = {
    text: "Texte",
    longText: "Texte long",
    url: "Lien",
    image: "Image",
    list: "Liste",
};

/**
 * Toutes les valeurs issues de l'analyse (libellés, valeurs par défaut, URL) sont affichées comme
 * du TEXTE : aucun HTML n'est injecté et aucune image détectée n'est chargée.
 */
const preview = (value: unknown): string => {
    if (value === undefined || value === null) return "—";
    if (Array.isArray(value)) return `${value.length} élément(s)`;
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return text.length > 120 ? `${text.slice(0, 117)}…` : text;
};

function FieldRow({ field, value }: { field: AnyFieldDescriptor; value: unknown }) {
    return (
        <li className="py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{field.label}</span>
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{field.id}</code>
                <Badge variant="muted">{FIELD_TYPE_LABELS[field.type]}</Badge>
                {field.type === "list" && <span className="text-xs text-muted-foreground">{field.itemCount} élément(s)</span>}
            </div>
            {field.type === "list" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                    Champs de chaque élément : {field.itemFields.map((f) => `${f.label} (${FIELD_TYPE_LABELS[f.type]})`).join(", ")}
                </p>
            ) : (
                <p className="mt-1 break-all text-xs text-muted-foreground">Valeur détectée : {preview(value)}</p>
            )}
        </li>
    );
}

function SectionCard({ section, defaults }: { section: SectionDescriptor; defaults: Record<string, unknown> | undefined }) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    <span className="flex flex-wrap items-center gap-2">
                        {section.label}
                        <Badge>{section.kind}</Badge>
                        <code className="text-xs font-normal text-muted-foreground">{section.id}</code>
                    </span>
                </CardTitle>
                <CardDescription>{section.fields.length} champ(s) éditable(s)</CardDescription>
            </CardHeader>
            <CardContent>
                <ul className="divide-y divide-border">
                    {section.fields.map((field) => (
                        <FieldRow key={field.id} field={field} value={defaults?.[field.id]} />
                    ))}
                </ul>
            </CardContent>
        </Card>
    );
}

function AnalysisResult({ result, onCreateContent }: { result: ParseResult; onCreateContent(result: ParseResult): void }) {
    return (
        <section aria-labelledby="resultat-analyse" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <h2 id="resultat-analyse" className="text-lg font-semibold">
                    Résultat de l'analyse
                </h2>
                <Badge variant={result.status === "complete" ? "success" : "warning"}>
                    {result.status === "complete" ? "Complète" : "Partielle"}
                </Badge>
                <span className="text-sm text-muted-foreground">
                    {result.stats.sections} section(s) · {result.stats.fields} champ(s) · fournisseur {result.provider.name}
                </span>
            </div>

            {result.warnings.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>
                            <span className="flex items-center gap-2">
                                <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
                                Avertissements ({result.warnings.length})
                            </span>
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <ul className="list-disc space-y-1 pl-5 text-sm">
                            {result.warnings.map((warning, index) => (
                                <li key={`${warning.code}-${index}`}>
                                    <code className="text-xs">{warning.code}</code> — {warning.message}
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                {result.sections.map((section) => (
                    <SectionCard key={section.id} section={section} defaults={result.defaults[section.id]} />
                ))}
            </div>

            <Button onClick={() => onCreateContent(result)}>
                Créer un contenu à partir de cette analyse
            </Button>

            <details className="rounded-xl border border-border bg-card p-4">
                <summary className="cursor-pointer text-sm font-medium">JSON Schema généré ({result.jsonSchemaDialect})</summary>
                <pre className="mt-3 max-h-[28rem] overflow-auto rounded-lg bg-muted p-3 text-xs">
                    {JSON.stringify(result.jsonSchema, null, 2)}
                </pre>
            </details>
        </section>
    );
}

/** Analyse IA d'un instantané HTML/DOM : détection des sections et champs éditables (mois 2). */
export function AiAnalysisPage() {
    const p = useAiAnalysisPresenter();
    const navigate = useNavigate();
    const htmlId = useId();
    const siteId = useId();
    const fileId = useId();
    const helpId = useId();
    const fileInput = useRef<HTMLInputElement>(null);

    return (
        <div className="space-y-6">
            <header className="space-y-1">
                <h1 className="flex items-center gap-2 text-2xl font-bold">
                    <Sparkles className="size-6 text-indigo-600" aria-hidden="true" />
                    Analyse IA
                </h1>
                <p className="text-muted-foreground">
                    Collez le HTML rendu d'une page (par exemple copié depuis les outils de développement du navigateur) ou
                    importez un fichier .html. Le service détecte les sections et les champs éditables et produit un JSON Schema.
                </p>
            </header>

            <Card>
                <CardContent className="space-y-4 pt-6">
                    <div className="space-y-2">
                        <Label htmlFor={siteId}>Nom du site (facultatif)</Label>
                        <Input id={siteId} value={p.siteName} maxLength={120} onChange={(e) => p.setSiteName(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor={htmlId}>HTML à analyser</Label>
                        <textarea
                            id={htmlId}
                            value={p.html}
                            onChange={(e) => p.setHtml(e.target.value)}
                            aria-describedby={helpId}
                            aria-invalid={p.tooLong || undefined}
                            rows={10}
                            spellCheck={false}
                            className="w-full rounded-lg border border-input bg-card p-3 font-mono text-xs outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-destructive"
                        />
                        <p id={helpId} className={p.tooLong ? "text-sm text-red-800" : "text-sm text-muted-foreground"}>
                            {p.html.length.toLocaleString("fr-FR")} caractère(s)
                            {p.maxChars !== undefined && ` sur ${p.maxChars.toLocaleString("fr-FR")} autorisés`}
                            {p.tooLong && " — limite dépassée"}. Les scripts ne sont jamais exécutés ; aucune URL n'est récupérée.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Button onClick={() => void p.analyze()} disabled={!p.canAnalyze}>
                            <Sparkles className={p.state.status === "running" ? "animate-pulse" : undefined} aria-hidden="true" />
                            {p.state.status === "running" ? "Analyse en cours…" : "Analyser"}
                        </Button>
                        <Button variant="outline" onClick={() => fileInput.current?.click()}>
                            <FileUp aria-hidden="true" />
                            Importer un fichier .html
                        </Button>
                        <input
                            ref={fileInput}
                            id={fileId}
                            aria-label="Fichier HTML à analyser"
                            tabIndex={-1}
                            type="file"
                            accept=".html,.htm,text/html"
                            className="sr-only"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void p.loadFile(file);
                                e.target.value = "";
                            }}
                        />
                        {p.capabilities && (
                            <span className="text-xs text-muted-foreground">Fournisseur : {p.capabilities.provider}</span>
                        )}
                    </div>
                </CardContent>
            </Card>

            <div aria-live="polite" aria-busy={p.state.status === "running"}>
                {p.state.status === "error" && <p className="text-sm text-red-800">{p.state.message}</p>}
                {p.state.status === "done" && (
                    <AnalysisResult
                        result={p.state.result}
                        onCreateContent={(result) => {
                            const schemaTitle = result.jsonSchema.title;
                            navigate("/contenus/nouveau", {
                                state: {
                                    title: result.siteName ?? (typeof schemaTitle === "string" ? schemaTitle : "Nouveau contenu"),
                                    ...(result.siteName ? { siteName: result.siteName } : {}),
                                    jsonSchema: result.jsonSchema,
                                    data: result.defaults,
                                },
                            });
                        }}
                    />
                )}
            </div>
        </div>
    );
}
