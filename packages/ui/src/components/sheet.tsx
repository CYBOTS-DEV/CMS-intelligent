import type { ComponentProps } from "react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "../lib/utils";

/** Panneau latéral (Shadcn « Sheet ») basé sur Radix Dialog : focus piégé, Échap pour fermer. */
export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

export function SheetContent({
    className,
    children,
    side = "right",
    closeLabel = "Fermer",
    ...props
}: ComponentProps<typeof SheetPrimitive.Content> & { side?: "left" | "right"; closeLabel?: string }) {
    return (
        <SheetPrimitive.Portal>
            <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
            <SheetPrimitive.Content
                data-slot="sheet-content"
                className={cn(
                    "fixed inset-y-0 z-50 flex w-72 max-w-[85vw] flex-col gap-4 shadow-xl transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:duration-300 data-[state=closed]:duration-200",
                    side === "right"
                        ? "right-0 data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right"
                        : "left-0 data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
                    className,
                )}
                {...props}
            >
                {children}
                <SheetPrimitive.Close
                    className="absolute top-4 right-4 rounded-md p-1 opacity-80 outline-none hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/60"
                    aria-label={closeLabel}
                >
                    <XIcon className="size-5" aria-hidden="true" />
                </SheetPrimitive.Close>
            </SheetPrimitive.Content>
        </SheetPrimitive.Portal>
    );
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof SheetPrimitive.Title>) {
    return <SheetPrimitive.Title className={cn("text-base font-bold", className)} {...props} />;
}

export function SheetDescription({ className, ...props }: ComponentProps<typeof SheetPrimitive.Description>) {
    return <SheetPrimitive.Description className={cn("text-sm opacity-80", className)} {...props} />;
}