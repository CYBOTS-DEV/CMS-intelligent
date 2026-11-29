import { Route, Routes } from "react-router";
import type { ReactNode } from "react";
import { NAV_ITEMS, type NavItem } from "../model/navigation";
import { useAuth } from "../presenters/auth-context";
import { AppShell } from "../views/layout/app-shell";
import { AiAnalysisPage } from "../views/pages/ai-analysis-page";
import { DashboardPage } from "../views/pages/dashboard-page";
import { LoginPage } from "../views/pages/login-page";
import { NotFoundPage } from "../views/pages/not-found-page";
import { UpcomingPage } from "../views/pages/upcoming-page";
import { RequireAuth } from "../views/routing/require-auth";

/** Contrôle d'accès côté interface (le contrôle qui fait foi reste côté API). */
function RoleGate({ item, children }: { item: NavItem; children?: ReactNode }) {
    const { user } = useAuth();
    if (!user || (item.roles && !item.roles.includes(user.role))) return <NotFoundPage />;
    return children ?? <UpcomingPage item={item} />;
}

/** Pages développées, indexées par chemin (les autres affichent « Fonctionnalité prévue »). */
const PAGES: Record<string, ReactNode> = {
    "/analyse-ia": <AiAnalysisPage />,
};

export function AppRoutes() {
    return (
        <Routes>
            <Route path="/connexion" element={<LoginPage />} />
            <Route
                element={
                    <RequireAuth>
                        <AppShell />
                    </RequireAuth>
                }
            >
                <Route index element={<DashboardPage />} />
                {NAV_ITEMS.filter((item) => item.to !== "/").map((item) => (
                    <Route
                        key={item.to}
                        path={item.to}
                        element={<RoleGate item={item}>{item.available ? PAGES[item.to] : undefined}</RoleGate>}
                    />
                ))}
                <Route path="*" element={<NotFoundPage />} />
            </Route>
        </Routes>
    );
}