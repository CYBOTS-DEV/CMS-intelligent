import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { LogOut, Menu } from "lucide-react";
import { Button, Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@cms-intelligent/ui";
import { navItemsFor } from "../../model/navigation";
import { ROLE_LABELS } from "../../model/types";
import { useAuth } from "../../presenters/auth-context";
import { UserAvatar } from "../components/user-avatar";
import { SideNav } from "./side-nav";

const Logo = () => (
    <span
        aria-hidden="true"
        className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-lg font-extrabold text-white"
    >
        C
    </span>
);

/**
 * Coquille de l'application (variante B « tableau de bord moderne ») :
 * contenu à gauche, menu principal en rail sombre à DROITE pour tous les rôles,
 * tiroir s'ouvrant à droite sur mobile. Un seul élément <main>.
 */
export function AppShell() {
    const { user, logout } = useAuth();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const { pathname } = useLocation();
    if (!user) return null;
    const items = navItemsFor(user.role);
    const current = items.find((item) => (item.to === "/" ? pathname === "/" : pathname.startsWith(item.to)));

    return (
        <div className="flex min-h-dvh bg-background text-foreground">
            <div className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-2 focus-within:left-2 focus-within:z-50 focus-within:flex focus-within:gap-2">
                <a href="#contenu" className="rounded-md bg-card px-3 py-2 font-semibold shadow outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
                    Aller au contenu
                </a>
                <a href="#menu-principal" className="rounded-md bg-card px-3 py-2 font-semibold shadow outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
                    Aller au menu principal
                </a>
            </div>

            <div className="flex min-w-0 flex-1 flex-col">
                <header className="flex items-center gap-3 px-4 pt-5 pb-2 md:px-8 md:pt-7">
                    <p className="truncate text-xl font-bold tracking-tight md:text-2xl">{current?.label ?? "CMS Intelligent"}</p>
                    <div className="ml-auto flex items-center gap-2">
                        <div className="hidden items-center gap-2.5 rounded-full border border-border bg-card py-1.5 pr-3 pl-1.5 text-sm sm:flex">
                            <UserAvatar name={user.name} />
                            <span className="font-semibold">{user.name}</span>
                            <span className="text-muted-foreground">· {ROLE_LABELS[user.role]}</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => void logout()} aria-label="Se déconnecter">
                            <LogOut />
                            <span className="hidden sm:inline">Se déconnecter</span>
                        </Button>
                        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                            <SheetTrigger asChild>
                                <Button variant="outline" size="icon" className="md:hidden" aria-label="Ouvrir le menu principal">
                                    <Menu />
                                </Button>
                            </SheetTrigger>
                            <SheetContent side="right" className="border-0 bg-slate-900 p-4 text-slate-100" closeLabel="Fermer le menu">
                                <div className="flex items-center gap-3 pr-8">
                                    <Logo />
                                    <div>
                                        <SheetTitle>Menu principal</SheetTitle>
                                        <SheetDescription>
                                            {user.name} · {ROLE_LABELS[user.role]}
                                        </SheetDescription>
                                    </div>
                                </div>
                                <nav aria-label="Menu principal (mobile)">
                                    <SideNav items={items} layout="drawer" onNavigate={() => setDrawerOpen(false)} />
                                </nav>
                            </SheetContent>
                        </Sheet>
                    </div>
                </header>

                <main id="contenu" tabIndex={-1} className="flex-1 px-4 pt-2 pb-16 outline-none md:px-8">
                    <Outlet />
                </main>
            </div>

            <aside
                id="menu-principal"
                aria-label="Menu principal"
                data-position="right"
                className="sticky top-0 hidden h-dvh w-24 shrink-0 flex-col items-center gap-1.5 bg-slate-900 px-2 py-4 md:flex"
            >
                <Link to="/" aria-label="CMS Intelligent — tableau de bord" className="mb-3 rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-indigo-300">
                    <Logo />
                </Link>
                <nav aria-label="Navigation principale" className="w-full">
                    <SideNav items={items} layout="rail" />
                </nav>
                <div className="mt-auto pt-3">
                    <UserAvatar name={user.name} className="size-9" />
                </div>
            </aside>
        </div>
    );
}