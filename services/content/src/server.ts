import "dotenv/config";
import { AccessTokenService, createLogger } from "@cms-intelligent/shared";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase, isDatabaseUp } from "./config/database.js";
import { loadEnv } from "./config/env.js";
import { createContainer } from "./container.js";

const env = loadEnv();
const logger = createLogger("content-service", env.LOG_LEVEL);
const container = createContainer(env.MEDIA_STORAGE_DIR);
const accessTokens = new AccessTokenService({
    secret: env.JWT_ACCESS_SECRET,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    ttlSeconds: 900,
});

const app = createApp({
    accessTokens,
    content: container.content,
    sites: container.sites,
    media: container.media,
    audit: container.audit,
    logger,
    trustProxy: env.TRUST_PROXY,
    healthChecks: { mongodb: isDatabaseUp },
});

const start = async (): Promise<void> => {
    await connectDatabase(env.MONGODB_URI, logger);
    const server = app.listen(env.PORT, "127.0.0.1", () => {
        logger.info(`ContentService démarré sur http://127.0.0.1:${env.PORT}`);
    });
    const shutdown = () => {
        server.close(() => void disconnectDatabase().finally(() => process.exit(0)));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
};

start().catch(() => {
    logger.error("Échec du démarrage de ContentService.");
    process.exit(1);
});