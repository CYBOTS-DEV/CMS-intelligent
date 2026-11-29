import type { ComponentProps } from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

export const buttonVariants = cva(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    {
        variants: {
            variant: {
                default: "bg-primary text-primary-foreground hover:bg-primary/90",
                secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
                outline: "border border-border bg-card hover:bg-muted",
                ghost: "hover:bg-muted",
                destructive: "bg-destructive text-white hover:bg-destructive/90",
            },
            size: {
                default: "h-10 px-4",
                sm: "h-8 px-3 text-xs",
                lg: "h-11 px-6",
                icon: "size-10",
            },
        },
        defaultVariants: { variant: "default", size: "default" },
    },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
    if (asChild) {
        return <Slot.Root data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
    }
    return (
        <button
            data-slot="button"
            type={type ?? "button"}
            className={cn(buttonVariants({ variant, size }), className)}
            {...props}
        />
    );
}