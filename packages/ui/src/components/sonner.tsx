import type { ComponentProps } from "react";
import { Toaster as Sonner, toast } from "sonner";

/**
 * Conteneur des toasts (Shadcn « Sonner »). Placé en bas à gauche pour ne pas
 * recouvrir le menu principal situé à droite. Les toasts sont annoncés aux
 * lecteurs d'écran par sonner (région aria-live).
 */
export function Toaster(props: ComponentProps<typeof Sonner>) {
    return (
        <Sonner
            position="bottom-left"
            richColors
            closeButton
            duration={5000}
            containerAriaLabel="Notifications"
            toastOptions={{ classNames: { toast: "rounded-xl text-sm" } }}
            {...props}
        />
    );
}

export { toast };