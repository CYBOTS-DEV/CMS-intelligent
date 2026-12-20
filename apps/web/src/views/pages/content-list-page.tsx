import { Link } from "react-router";
import { ArrowRight, FilePlus2 } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@cms-intelligent/ui";
import { useContentListPresenter } from "../../presenters/use-content-list-presenter";

export function ContentListPage() {
    const { state, reload } = useContentListPresenter();

    return (
        <div className="space-y-6">
            <header className="space-y-1">
                <h1 className="text-2xl font-bold">Contenus</h1>
                <p className="text-muted-foreground">Contenus créés à partir des schémas générés par l’analyse IA.</p>
            </header>

            {state.status === "loading" && <p role="status">Chargement des contenus…</p>}
            {state.status === "error" && (
                <div className="space-y-3">
                    <p className="text-sm text-destructive" role="alert">{state.message}</p>
                    <Button type="button" variant="outline" onClick={reload}>Réessayer</Button>
                </div>
            )}
            {state.status === "ready" && state.contents.length === 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Aucun contenu</CardTitle>
                        <CardDescription>Lancez une analyse IA pour générer un formulaire éditable.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild>
                            <Link to="/analyse-ia"><FilePlus2 aria-hidden="true" />Créer depuis une analyse IA</Link>
                        </Button>
                    </CardContent>
                </Card>
            )}
            {state.status === "ready" && state.contents.length > 0 && (
                <ul className="grid gap-4 md:grid-cols-2">
                    {state.contents.map((content) => (
                        <li key={content.id}>
                            <Card className="h-full">
                                <CardHeader>
                                    <CardTitle>{content.title}</CardTitle>
                                    <CardDescription>
                                        {content.siteName ?? "Sans nom de site"} · version {content.version}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="flex items-center justify-between gap-4">
                                    <span className="text-xs text-muted-foreground">
                                        Modifié le {new Date(content.updatedAt).toLocaleString("fr-FR")}
                                    </span>
                                    <Button asChild variant="outline" size="sm">
                                        <Link to={`/contenus/${encodeURIComponent(content.id)}`}>
                                            Modifier <ArrowRight aria-hidden="true" />
                                        </Link>
                                    </Button>
                                </CardContent>
                            </Card>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
