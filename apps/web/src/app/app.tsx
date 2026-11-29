import { useState, type ReactNode } from "react";
import { BrowserRouter } from "react-router";
import { Toaster } from "@cms-intelligent/ui";
import { AuthProvider } from "../presenters/auth-context";
import { createDependencies, DependenciesContext, type Dependencies } from "../presenters/dependencies";
import { AppRoutes } from "./app-routes";

/** Fournisseurs communs (injection des dépendances, session, toasts). */
export function AppProviders({ deps, children }: { deps: Dependencies; children: ReactNode }) {
    return (
        <DependenciesContext.Provider value={deps}>
            <AuthProvider>{children}</AuthProvider>
            <Toaster />
        </DependenciesContext.Provider>
    );
}

export function App() {
    const [deps] = useState(() => createDependencies());
    return (
        <BrowserRouter>
            <AppProviders deps={deps}>
                <AppRoutes />
            </AppProviders>
        </BrowserRouter>
    );
}