import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

export function Input({ className, type, ...props }: ComponentProps<"input">) {
    return (
        <input
            data-slot="input"
            type={type}
            className={cn(
                "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
                className,
            )}
            {...props}
        />
    );
}