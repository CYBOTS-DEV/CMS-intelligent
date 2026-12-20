/**
 * MongoDB local de DÉVELOPPEMENT, sans Docker ni installation système.
 * Lance un replica set à un membre avec le binaire mongod géré par mongodb-memory-server (téléchargé une fois dans
 * %USERPROFILE%\.cache\mongodb-binaries) avec des données PERSISTANTES dans .data/mongo.
 *
 * Usage : pnpm db:dev (laisser le terminal ouvert, Ctrl+C pour arrêter).
 * Écoute uniquement sur 127.0.0.1, sans authentification : réservé au poste de développement.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startPersistentMongo } from "./persistent-mongo.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const dbPath = path.resolve(process.env.MONGO_DEV_DBPATH ?? path.join(repoRoot, ".data", "mongo"));
const port = Number(process.env.MONGO_DEV_PORT ?? 27017);

const main = async (): Promise<void> => {
    const server = await startPersistentMongo({ dbPath, port });

    console.log(`MongoDB replica set de développement prêt : ${server.uri}`);
    console.log(`Données persistantes : ${dbPath}`);
    console.log("Ctrl+C pour arrêter.");

    let stopping: Promise<void> | undefined;
    const shutdown = (): void => {
        stopping ??= server.stop().catch((error: unknown) => {
            console.error("Échec de l’arrêt de MongoDB :", error);
            process.exitCode = 1;
        });
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
};

main().catch((error: unknown) => {
    console.error("Échec du démarrage MongoDB :", error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
