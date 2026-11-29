import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        // Les tests utilisent directement les sources du paquet partagé (pas besoin de le compiler).
        alias: { "@cms-intelligent/shared": fileURLToPath(new URL("../../packages/shared/src/index.ts", import.meta.url)) },
    },
    test: {
        environment: "node",
        include: ["test/**/*.test.ts"],
    },
});