import mongoose from "mongoose";
import type { Logger } from "@cms-intelligent/shared";

export const connectDatabase = async (uri: string, logger: Logger): Promise<void> => {
    try {
        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 5000,
        });
        // Création des index (unicité de l'e-mail, TTL des refresh tokens).
        await mongoose.syncIndexes();
        logger.info("MongoDB connecté");
    } catch (error) {
        // L'URI peut contenir des identifiants : on ne la journalise pas.
        logger.error("Connexion MongoDB impossible", {
            error: error instanceof Error ? error.message : String(error),
        });
        throw error;
    }
};

export const isDatabaseUp = (): boolean => mongoose.connection.readyState === 1;

export const disconnectDatabase = (): Promise<void> => mongoose.disconnect();