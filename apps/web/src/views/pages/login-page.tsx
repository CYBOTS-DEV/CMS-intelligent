import { Navigate, useLocation, useNavigate } from "react-router";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { Button, Input, Label } from "@cms-intelligent/ui";
import { useAuth } from "../../presenters/auth-context";
import { useLoginPresenter } from "../../presenters/use-login-presenter";
import { FullPageLoader } from "../routing/require-auth";

export function LoginPage() {
    const { status } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const from = (location.state as { from?: string } | null)?.from ?? "/";
    const p = useLoginPresenter(() => navigate(from === "/connexion" ? "/" : from, { replace: true }));

    if (status === "loading") return <FullPageLoader label="Vérification de la session…" />;
    if (status === "authenticated") return <Navigate to="/" replace />;

    return (
        <div className="grid min-h-dvh bg-background md:grid-cols-2">
            <main className="flex items-center justify-center px-4 py-10">
                <form noValidate onSubmit={(e) => void p.submit(e)} className="w-full max-w-sm space-y-5" aria-describedby={p.formError ? "login-error" : undefined}>
                    <div className="space-y-2">
                        <span aria-hidden="true" className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-lg font-extrabold text-white">
                            C
                        </span>
                        <h1 className="text-2xl font-bold tracking-tight">Connexion au CMS</h1>
                        <p className="text-sm text-muted-foreground">Accédez à l'administration de vos sites.</p>
                    </div>

                    {p.formError && (
                        <p id="login-error" role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                            {p.formError}
                        </p>
                    )}

                    <div className="space-y-2">
                        <Label htmlFor="email">Adresse e-mail</Label>
                        <Input
                            id="email"
                            type="email"
                            autoComplete="username"
                            required
                            value={p.email}
                            onChange={(e) => p.setEmail(e.target.value)}
                            aria-invalid={p.fieldErrors.email ? true : undefined}
                            aria-describedby={p.fieldErrors.email ? "email-error" : undefined}
                        />
                        {p.fieldErrors.email && (
                            <p id="email-error" className="text-sm text-red-700">
                                {p.fieldErrors.email}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="password">Mot de passe</Label>
                        <Input
                            id="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={p.password}
                            onChange={(e) => p.setPassword(e.target.value)}
                            aria-invalid={p.fieldErrors.password ? true : undefined}
                            aria-describedby={p.fieldErrors.password ? "password-error" : undefined}
                        />
                        {p.fieldErrors.password && (
                            <p id="password-error" className="text-sm text-red-700">
                                {p.fieldErrors.password}
                            </p>
                        )}
                    </div>

                    <Button type="submit" className="w-full" disabled={p.submitting}>
                        {p.submitting && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                        {p.submitting ? "Connexion en cours…" : "Se connecter"}
                    </Button>

                    <p className="text-xs text-muted-foreground">
                        Les comptes sont créés par un administrateur. L'inscription publique est désactivée par défaut.
                    </p>
                </form>
            </main>
            <div
                aria-hidden="true"
                className="hidden flex-col justify-end bg-gradient-to-br from-indigo-900 via-violet-700 to-pink-700 p-12 text-white md:flex"
            >
                <ShieldCheck className="mb-4 size-10 opacity-90" />
                <p className="text-2xl font-bold">CMS Intelligent</p>
                <p className="mt-2 max-w-md opacity-90">
                    Un CMS headless pour vos sites générés avec Lovable : l'IA détecte les zones éditables, vous gérez le contenu.
                </p>
            </div>
        </div>
    );
}