/**
 * MongoDB local de DÉVELOPPEMENT, sans Docker ni installation système.
 * Lance un replica set à un membre avec le binaire mongod géré par mongodb-memory-server (téléchargé une fois dans
 * %USERPROFILE%\.cache\mongodb-binaries) avec des données PERSISTANTES dans .data/mongo.
 *
 * Usage : pnpm db:dev (laisser le terminal ouvert, Ctrl+C pour arrêter).
 * Écoute uniquement sur 127.0.0.1, sans authentification : réservé au poste de développement.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const dbPath = path.resolve(process.env.MONGO_DEV_DBPATH ?? path.join(repoRoot, ".data", "mongo"));
const port = Number(process.env.MONGO_DEV_PORT ?? 27017);

mkdirSync(dbPath, { recursive: true });

const server = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
    instanceOpts: [{ port, dbPath }],
});

console.log(`MongoDB replica set de développement prêt : mongodb://127.0.0.1:${port}/`);
console.log(`Données persistantes : ${dbPath}`);
console.log("Ctrl+C pour arrêter.");

let stopping = false;
const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await server.stop({ doCleanup: false });
    process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
