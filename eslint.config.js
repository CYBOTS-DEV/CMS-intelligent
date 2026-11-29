// Configuration ESLint des paquets Node (services/* et packages/shared).
// apps/web et packages/ui ont leur propre configuration (React).
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
    globalIgnores(["**/dist", "**/coverage", "**/node_modules", "apps/**", "packages/ui/**"]),
    {
        files: ["**/*.ts"],
        extends: [js.configs.recommended, tseslint.configs.recommended],
        languageOptions: { globals: globals.node },
        rules: {
            "@typescript-eslint/no-unused-vars": [
                "error",
                { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
            ],
            "@typescript-eslint/consistent-type-imports": "error",
            "no-console": ["warn", { allow: ["warn", "error"] }],
        },
    },
    {
        files: ["**/scripts/**/*.ts", "**/logger.ts"],
        rules: { "no-console": "off" },
    },
]);