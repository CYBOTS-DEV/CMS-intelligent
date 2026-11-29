import "dotenv/config";
import { AccessTokenService, createLogger } from "@cms-intelligent/shared";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const logger = createLogger("ai-parser-service", env.LOG_LEVEL);
const accessTokens = new AccessTokenService({
    secret: env.JWT_ACCESS_SECRET,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    ttlSeconds: 900,
});

const app = createApp({ accessTokens, logger, trustProxy: env.TRUST_PROXY });
const server = app.listen(env.PORT, "127.0.0.1", () => {
    logger.info(`AiParserService (squelette) démarré sur http://127.0.0.1:${env.PORT}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);