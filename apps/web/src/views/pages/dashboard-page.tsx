import { Link } from "react-router";
import { RefreshCw, Server } from "lucide-react";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@cms-intelligent/ui";
import { navItemsFor } from "../../model/navigation";
import { ROLE_LABELS, type ServiceStatus } from "../../model/types";
import { useAuth } from "../../presenters/auth-context";
import { useHealthPresenter } from "../../presenters/use-health-presenter";
import { NavIcon } from "../components/nav-icon";

const SERVICE_LABELS: Record<string, string> = {
    auth: "AuthService",
    "ai-parser": "AiParserService",
    content: "ContentService",
};

const STATUS_BADGE: Record<ServiceStatus, { label: string; variant: "success" | "warning" | "danger" }> = {
    up: { label: "Opérationnel", variant: "success" },
    degraded: { label: "Dégradé", variant: "warning" },
    down: { label: "Injoignable", variant: "danger" },
};

function ServicesCard() {
    const { state, refresh } = useHealthPresenter();
    return (
        <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
                <div className="space-y-1">
                    <CardTitle>
                        <span className="flex items-center gap-2">
                            <Server className="size-4 text-indigo-600" aria-hidden="true" />
                            État des services
                        </span>
                    </CardTitle>
                    <CardDescription>Données réelles fournies par l'API Gateway.</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={state.status === "loading"}>
                    <RefreshCw className={state.status === "loading" ? "animate-spin" : undefined} aria-hidden="true" />
                    Actualiser
                </Button>
            </CardHeader>
            <CardContent aria-live="polite" aria-busy={state.status === "loading"}>
                {state.status === "loading" && <p className="text-sm text-muted-foreground">Vérification en cours…</p>}
                {state.status === "error" && (
                    <p className="text-sm text-red-800">
                        Impossible de joindre l'API Gateway. {state.message}
                    </p>
                )}
                {state.status === "ready" && (
                    <>
                        <ul className="divide-y divide-border">
                            <li className="flex items-center justify-between py-2 text-sm">
                                <span className="font-medium">API Gateway</span>
                                <Badge variant="success">Opérationnel</Badge>
                            </li>
                            {Object.entries(state.health.services).map(([name, status]) => (
                                <li key={name} className="flex items-center justify-between py-2 text-sm">
                                    <span className="font-medium">{SERVICE_LABELS[name] ?? name}</span>
                                    <Badge variant={STATUS_BADGE[status].variant}>{STATUS_BADGE[status].label}</Badge>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-2 text-xs text-muted-foreground">
                            Dernière vérification : {state.checkedAt.toLocaleTimeString("fr-FR")}
                        </p>
                    </>
                )}
            </CardContent>
        </Card>
    );
}

export function DashboardPage() {
    const { user } = useAuth();
    if (!user) return null;
    const upcoming = navItemsFor(user.role).filter((item) => !item.available);

    return (
        <div className="space-y-5">
            <h1 className="sr-only">Tableau de bord</h1>
            <section
                aria-labelledby="hero-title"
                className="flex flex-wrap items-center gap-5 rounded-[18px] bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-700 px-6 py-6 text-white md:px-7"
            >
                <div>
                    <h2 id="hero-title" className="text-xl font-bold">
                        Bonjour {user.name}
                    </h2>
                    <p className="opacity-90">
                        Vous êtes connecté en tant que {ROLE_LABELS[user.role].toLowerCase()} ({user.email}).
                    </p>
                </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
                <Card>
                    <CardHeader>
                        <CardTitle>Modules à venir</CardTitle>
                        <CardDescription>
                            Ces fonctionnalités du cahier des charges seront développées lors des mois suivants. Aucune donnée n'est encore disponible.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ul className="grid gap-3 sm:grid-cols-2">
                            {upcoming.map((item) => (
                                <li key={item.to}>
                                    <Link
                                        to={item.to}
                                        className="flex h-full gap-3 rounded-xl border border-border p-3 outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                    >
                                        <NavIcon name={item.icon} className="mt-0.5 size-5 shrink-0 text-indigo-600" />
                                        <span>
                                            <span className="flex items-center gap-2 font-semibold">
                                                {item.label}
                                                <Badge variant="warning">À venir</Badge>
                                            </span>
                                            <span className="mt-1 block text-sm text-muted-foreground">{item.description}</span>
                                        </span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
                <ServicesCard />
            </div>
        </div>
    );
}