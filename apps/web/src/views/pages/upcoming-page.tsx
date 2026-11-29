import { Link } from "react-router";
import { Hourglass } from "lucide-react";
import { Badge, Button, Card, CardContent } from "@cms-intelligent/ui";
import type { NavItem } from "../../model/navigation";
import { NavIcon } from "../components/nav-icon";

/** Page réservée à une fonctionnalité prévue plus tard : aucune donnée affichée. */
export function UpcomingPage({ item }: { item: NavItem }) {
    return (
        <Card className="mx-auto max-w-2xl">
            <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
                <span className="grid size-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-700">
                    <NavIcon name={item.icon} className="size-7" />
                </span>
                <div className="space-y-2">
                    <h1 className="text-xl font-bold">{item.label}</h1>
                    <Badge variant="warning">
                        <Hourglass className="size-3" aria-hidden="true" />
                        Fonctionnalité prévue — {item.plannedFor ?? "mois suivants"}
                    </Badge>
                </div>
                <p className="max-w-md text-muted-foreground">{item.description}</p>
                <p className="text-sm text-muted-foreground">Cet écran n'est pas encore développé ; aucune donnée n'y est affichée.</p>
                <Button asChild variant="outline">
                    <Link to="/">Retour au tableau de bord</Link>
                </Button>
            </CardContent>
        </Card>
    );
}