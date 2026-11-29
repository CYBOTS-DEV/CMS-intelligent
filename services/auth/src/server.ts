import "dotenv/config";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { connectDatabase, disconnectDatabase, isDatabaseUp } from "./config/database.js";
import { createContainer } from "./container.js";

const env = loadEnv();
const container = createContainer(env);
const { logger } = container;

const app = createApp({
    auth: container.auth,
    accessTokens: container.accessTokens,
    csrf: container.csrf,
    logger,
    publicRegistration: env.PUBLIC_REGISTRATION,
    trustProxy: env.TRUST_PROXY,
    healthChecks: { mongodb: isDatabaseUp },
});

const start = async (): Promise<void> => {
    await connectDatabase(env.MONGODB_URI, logger);
    const server = app.listen(env.PORT, "127.0.0.1", () => {
        logger.info(`AuthService démarré sur http://127.0.0.1:${env.PORT}`);
    });
    const shutdown = () => {
        server.close(() => void disconnectDatabase().finally(() => process.exit(0)));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
};

start().catch(() => {
    logger.error("Échec du démarrage d'AuthService");
    process.exit(1);
});