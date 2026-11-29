import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

export const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", {
    variants: {
        variant: {
            default: "bg-primary/10 text-primary",
            success: "bg-emerald-100 text-emerald-800",
            warning: "bg-amber-100 text-amber-900",
            danger: "bg-red-100 text-red-800",
            muted: "bg-muted text-muted-foreground",
        },
    },
    defaultVariants: { variant: "default" },
});

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
    return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}