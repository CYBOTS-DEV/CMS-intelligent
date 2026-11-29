import "dotenv/config";
import { createLogger } from "@cms-intelligent/shared";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createContainer } from "./container.js";

const env = loadEnv();
const logger = createLogger("ai-parser-service", env.LOG_LEVEL);
const app = createApp(createContainer(env, logger));

const server = app.listen(env.PORT, "127.0.0.1", () => {
    // Seul le NOM du fournisseur est journalisé (jamais l'URL complète ni la clé).
    logger.info(`AiParserService démarré sur http://127.0.0.1:${env.PORT} (fournisseur LLM : ${env.LLM_PROVIDER})`);
});
// Une analyse peut attendre le LLM : le délai serveur doit couvrir LLM_TIMEOUT_MS.
server.requestTimeout = env.LLM_TIMEOUT_MS + 15_000;

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
