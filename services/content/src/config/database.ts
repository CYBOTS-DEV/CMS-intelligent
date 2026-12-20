import mongoose from "mongoose";
import type { Logger } from "@cms-intelligent/shared";

let listenersAttached = false;
let activeLogger: Logger | undefined;

const attachConnectionLogging = (): void => {
    if (listenersAttached) return;
    listenersAttached = true;
    mongoose.connection.on("disconnected", () => activeLogger?.warn("MongoDB déconnecté."));
    mongoose.connection.on("reconnected", () => activeLogger?.info("MongoDB reconnecté."));
    mongoose.connection.on("error", (error: unknown) =>
        activeLogger?.error("Erreur de connexion MongoDB.", {
            error: error instanceof Error ? error.name : "UnknownError",
        }),
    );
};

export const connectDatabase = async (uri: string, logger: Logger): Promise<void> => {
    activeLogger = logger;
    attachConnectionLogging();
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        await mongoose.syncIndexes();
        logger.info("MongoDB connecté.");
    } catch (error) {
        logger.error("Connexion MongoDB impossible.", {
            error: error instanceof Error ? error.name : "UnknownError",
        });
        throw error;
    }
};

export const isDatabaseUp = (): boolean => mongoose.connection.readyState === 1;

export const disconnectDatabase = (): Promise<void> => mongoose.disconnect();
