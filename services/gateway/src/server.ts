import "dotenv/config";
import { createLogger } from "@cms-intelligent/shared";
import { createGateway } from "./app.js";
import { loadEnv } from "./config/env.js";
import { buildRoutes, DEFAULT_TIMEOUTS } from "./routes.js";

const env = loadEnv();
const logger = createLogger("gateway", env.LOG_LEVEL);

const app = createGateway({
    routes: buildRoutes({
        auth: env.AUTH_SERVICE_URL,
        aiParser: env.AI_PARSER_SERVICE_URL,
        content: env.CONTENT_SERVICE_URL,
    }, { ...DEFAULT_TIMEOUTS, aiParserMs: env.AI_PARSER_PROXY_TIMEOUT_MS }),
    allowedOrigins: env.ALLOWED_ORIGINS,
    trustProxy: env.TRUST_PROXY,
    rateLimit: { windowMs: env.RATE_LIMIT_WINDOW_MINUTES * 60_000, max: env.RATE_LIMIT_MAX },
    logger,
});

const server = app.listen(env.PORT, "127.0.0.1", () => {
    logger.info(`API Gateway démarrée sur http://127.0.0.1:${env.PORT}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);