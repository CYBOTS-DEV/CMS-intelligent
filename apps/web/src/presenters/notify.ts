import { toast } from "@cms-intelligent/ui";
import { errorMessage } from "../model/api-error";

/** Point d'entrée unique des toasts de succès et d'erreur. */
export const notify = {
    success(message: string, description?: string) {
        toast.success(message, description ? { description } : undefined);
    },
    error(message: string, error?: unknown) {
        toast.error(message, error === undefined ? undefined : { description: errorMessage(error) });
    },
};