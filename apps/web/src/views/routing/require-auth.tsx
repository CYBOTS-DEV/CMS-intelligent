import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { LoaderCircle } from "lucide-react";
import { useAuth } from "../../presenters/auth-context";

export function FullPageLoader({ label }: { label: string }) {
    return (
        <div role="status" className="grid min-h-dvh place-items-center bg-background text-muted-foreground">
            <span className="flex items-center gap-2">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                {label}
            </span>
        </div>
    );
}

/** Garde de route : redirige vers /connexion si aucune session n'est active. */
export function RequireAuth({ children }: { children: ReactNode }) {
    const { status } = useAuth();
    const location = useLocation();
    if (status === "loading") return <FullPageLoader label="Vérification de la session…" />;
    if (status === "anonymous") return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
    return children;
}