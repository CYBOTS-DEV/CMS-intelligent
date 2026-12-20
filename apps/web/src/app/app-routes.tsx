import { Route, Routes } from "react-router";
import type { ReactNode } from "react";
import { NAV_ITEMS, type NavItem } from "../model/navigation";
import { useAuth } from "../presenters/auth-context";
import { AppShell } from "../views/layout/app-shell";
import { AiAnalysisPage } from "../views/pages/ai-analysis-page";
import { AuditPage } from "../views/pages/audit-page";
import { ContentEditorPage } from "../views/pages/content-editor-page";
import { ContentListPage } from "../views/pages/content-list-page";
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
    "/audit": <AuditPage />,
};
const CONTENT_ITEM = NAV_ITEMS.find((item) => item.to === "/contenus");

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
                {NAV_ITEMS.filter((item) => item.to !== "/" && item.to !== "/contenus").map((item) => (
                    <Route
                        key={item.to}
                        path={item.to}
                        element={<RoleGate item={item}>{item.available ? PAGES[item.to] : undefined}</RoleGate>}
                    />
                ))}
                {CONTENT_ITEM && (
                    <>
                        <Route path="/contenus" element={<RoleGate item={CONTENT_ITEM}><ContentListPage /></RoleGate>} />
                        <Route
                            path="/contenus/nouveau"
                            element={<RoleGate item={CONTENT_ITEM}><ContentEditorPage /></RoleGate>}
                        />
                        <Route
                            path="/contenus/:id"
                            element={<RoleGate item={CONTENT_ITEM}><ContentEditorPage /></RoleGate>}
                        />
                    </>
                )}
                <Route path="*" element={<NotFoundPage />} />
            </Route>
        </Routes>
    );
}