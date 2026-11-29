import { FileText, Image, LayoutDashboard, ScrollText, Sparkles, Users, type LucideIcon } from "lucide-react";
import type { NavIcon as NavIconName } from "../../model/navigation";

const ICONS: Record<NavIconName, LucideIcon> = {
    dashboard: LayoutDashboard,
    content: FileText,
    ai: Sparkles,
    media: Image,
    audit: ScrollText,
    users: Users,
};

export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
    const Icon = ICONS[name];
    return <Icon className={className} aria-hidden="true" />;
}