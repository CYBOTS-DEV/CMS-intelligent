/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    // Les appels /api sont relayés vers l'API Gateway : même origine pour le navigateur,
    // donc cookies SameSite=Strict utilisables sans CORS en développement.
    const gateway = env.VITE_GATEWAY_URL ?? "http://127.0.0.1:4000";

    return {
        plugins: [react(), tailwindcss()],
        server: {
            host: "localhost",
            port: 5173,
            strictPort: true,
            proxy: { "/api": { target: gateway, changeOrigin: false, xfwd: true } },
        },
        preview: {
            host: "localhost",
            port: 4173,
            proxy: { "/api": { target: gateway, changeOrigin: false, xfwd: true } },
        },
        test: {
            environment: "jsdom",
            setupFiles: ["./test/setup.ts"],
            include: ["test/**/*.test.{ts,tsx}"],
            css: false,
        },
    };
});