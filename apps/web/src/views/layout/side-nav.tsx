import { NavLink } from "react-router";
import { cn } from "@cms-intelligent/ui";
import type { NavItem } from "../../model/navigation";
import { NavIcon } from "../components/nav-icon";

interface SideNavProps {
    items: NavItem[];
    /** `rail` = colonne d'icônes (bureau), `drawer` = liste dans le tiroir mobile. */
    layout: "rail" | "drawer";
    onNavigate?: () => void;
}

/** Liste de navigation du menu principal (toujours affiché à droite de l'écran). */
export function SideNav({ items, layout, onNavigate }: SideNavProps) {
    const rail = layout === "rail";
    return (
        <ul className={cn("grid w-full gap-1.5", rail ? "" : "mt-2")}>
            {items.map((item) => (
                <li key={item.to}>
                    <NavLink
                        to={item.to}
                        end={item.to === "/"}
                        onClick={onNavigate}
                        title={item.available ? item.label : `${item.label} — prévu pour les mois suivants`}
                        className={({ isActive }) =>
                            cn(
                                "relative flex items-center rounded-xl text-slate-300 outline-none transition-colors hover:bg-slate-800 hover:text-white focus-visible:ring-[3px] focus-visible:ring-indigo-300",
                                rail ? "flex-col gap-1 px-1 py-2.5 text-center text-[11px] leading-tight" : "gap-3 px-3 py-2.5 text-sm",
                                isActive && "bg-indigo-600 text-white hover:bg-indigo-600",
                            )
                        }
                    >
                        <NavIcon name={item.icon} className={rail ? "size-[22px]" : "size-5"} />
                        <span>{item.label}</span>
                        {!item.available && (
                            <>
                                <span
                                    aria-hidden="true"
                                    className={cn("size-2 rounded-full bg-amber-400", rail ? "absolute top-1.5 right-2.5" : "ml-auto")}
                                />
                                <span className="sr-only"> (à venir)</span>
                            </>
                        )}
                    </NavLink>
                </li>
            ))}
        </ul>
    );
}