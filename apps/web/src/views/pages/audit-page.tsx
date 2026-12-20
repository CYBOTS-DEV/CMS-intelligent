import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@cms-intelligent/ui";
import { useAuditPresenter } from "../../presenters/use-audit-presenter";

const actionLabels: Record<string, string> = {
    "content.created": "Contenu créé",
    "content.updated": "Contenu modifié",
    "content.deleted": "Contenu supprimé",
    "content.published": "Contenu publié",
    "content.unpublished": "Publication retirée",
    "site.created": "Site créé",
    "site.key.rotated": "Clé de site renouvelée",
    "site.key.revoked": "Clé de site révoquée",
    "site.updated": "Site modifié",
    "media.uploaded": "Média téléversé",
};

export function AuditPage() {
    const { state, reload, setPage } = useAuditPresenter();

    return (
        <div className="space-y-6">
            <header className="space-y-1">
                <h1 className="text-2xl font-bold">Journal d’audit</h1>
                <p className="text-muted-foreground">Historique des opérations effectuées dans le CMS.</p>
            </header>
            {state.status === "loading" && <p role="status">Chargement du journal…</p>}
            {state.status === "error" && (
                <div className="space-y-3">
                    <p role="alert" className="text-sm text-destructive">{state.message}</p>
                    <Button type="button" variant="outline" onClick={reload}>Réessayer</Button>
                </div>
            )}
            {state.status === "ready" && (
                <>
                    <Card>
                        <CardHeader>
                            <CardTitle>Opérations</CardTitle>
                            <CardDescription>{state.total} événement(s) enregistré(s)</CardDescription>
                        </CardHeader>
                        <CardContent>
                            {state.events.length === 0 ? (
                                <p>Aucun événement enregistré.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead>
                                            <tr className="border-b text-muted-foreground">
                                                <th className="p-2">Date</th>
                                                <th className="p-2">Action</th>
                                                <th className="p-2">Auteur</th>
                                                <th className="p-2">Cible</th>
                                                <th className="p-2">Identifiant</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {state.events.map((event) => (
                                                <tr key={event.id} className="border-b last:border-0">
                                                    <td className="p-2">{new Date(event.occurredAt).toLocaleString("fr-FR")}</td>
                                                    <td className="p-2">{actionLabels[event.action] ?? event.action}</td>
                                                    <td className="p-2">{event.actorId} ({event.actorRole})</td>
                                                    <td className="p-2">{event.targetType}</td>
                                                    <td className="p-2 font-mono text-xs">{event.targetId}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                    <nav aria-label="Pagination du journal" className="flex items-center justify-between">
                        <Button type="button" variant="outline" disabled={state.page <= 1} onClick={() => setPage(state.page - 1)}>
                            Précédent
                        </Button>
                        <span>Page {state.page} sur {Math.max(state.pages, 1)}</span>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={state.page >= state.pages}
                            onClick={() => setPage(state.page + 1)}
                        >
                            Suivant
                        </Button>
                    </nav>
                </>
            )}
        </div>
    );
}
