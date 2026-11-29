import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginInput } from "../model/auth.model";
import type { User } from "../model/types";
import { useDependencies } from "./dependencies";
import { notify } from "./notify";

type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthState {
    status: AuthStatus;
    user: User | null;
    login(input: LoginInput): Promise<User>;
    logout(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Presenter de session : restaure la session au démarrage et expose login/logout aux vues. */
export function AuthProvider({ children }: { children: ReactNode }) {
    const { auth, api } = useDependencies();
    const [user, setUser] = useState<User | null>(null);
    const [status, setStatus] = useState<AuthStatus>("loading");

    useEffect(() => {
        let cancelled = false;
        auth.restore()
            .then((restored) => {
                if (cancelled) return;
                setUser(restored);
                setStatus(restored ? "authenticated" : "anonymous");
            })
            .catch(() => {
                if (!cancelled) setStatus("anonymous");
            });
        return () => {
            cancelled = true;
        };
    }, [auth]);

    useEffect(
        () =>
            api.onSessionExpired(() => {
                setUser(null);
                setStatus("anonymous");
                notify.error("Votre session a expiré. Veuillez vous reconnecter.");
            }),
        [api],
    );

    const login = useCallback(
        async (input: LoginInput) => {
            const loggedIn = await auth.login(input);
            setUser(loggedIn);
            setStatus("authenticated");
            return loggedIn;
        },
        [auth],
    );

    const logout = useCallback(async () => {
        try {
            await auth.logout();
            notify.success("Vous êtes déconnecté.");
        } catch (error) {
            notify.error("La déconnexion côté serveur a échoué.", error);
        } finally {
            setUser(null);
            setStatus("anonymous");
        }
    }, [auth]);

    const value = useMemo(() => ({ status, user, login, logout }), [status, user, login, logout]);
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("useAuth doit être utilisé dans <AuthProvider>.");
    return ctx;
}