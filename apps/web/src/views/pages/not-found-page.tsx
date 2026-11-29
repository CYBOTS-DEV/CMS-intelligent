import { Link } from "react-router";
import { Button } from "@cms-intelligent/ui";

export function NotFoundPage() {
    return (
        <div className="mx-auto max-w-md space-y-4 py-16 text-center">
            <h1 className="text-2xl font-bold">Page introuvable</h1>
            <p className="text-muted-foreground">L'adresse demandée n'existe pas ou vous n'y avez pas accès.</p>
            <Button asChild>
                <Link to="/">Retour au tableau de bord</Link>
            </Button>
        </div>
    );
}