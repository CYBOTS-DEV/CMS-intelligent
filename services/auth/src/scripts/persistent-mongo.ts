import { mkdir } from "node:fs/promises";
import mongoose, { type Connection } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const HOST = "127.0.0.1";
const REPLICA_SET_NAME = "testset";
const PRIMARY_TIMEOUT_MS = 30_000;

type ReplicaSetMember = Record<string, unknown> & {
    _id: number;
    host: string;
};

type ReplicaSetConfig = Record<string, unknown> & {
    _id: string;
    version: number;
    members: ReplicaSetMember[];
};

type AdminDatabase = ReturnType<ReturnType<Connection["getClient"]>["db"]>;

const isReplicaSetMember = (value: unknown): value is ReplicaSetMember => {
    if (typeof value !== "object" || value === null) return false;
    const member = value as Record<string, unknown>;
    return typeof member._id === "number" && typeof member.host === "string";
};

const isReplicaSetConfig = (value: unknown): value is ReplicaSetConfig => {
    if (typeof value !== "object" || value === null) return false;
    const config = value as Record<string, unknown>;
    return (
        typeof config._id === "string" &&
        typeof config.version === "number" &&
        Array.isArray(config.members) &&
        config.members.every(isReplicaSetMember)
    );
};

export interface PersistentMongoOptions {
    dbPath: string;
    port: number;
}

export interface PersistentMongo {
    uri: string;
    stop: () => Promise<void>;
}

const errorDetails = (error: unknown): Record<string, unknown> | undefined =>
    typeof error === "object" && error !== null ? (error as Record<string, unknown>) : undefined;

const isAlreadyInitialized = (error: unknown): boolean => {
    const details = errorDetails(error);
    return details?.code === 23 || details?.codeName === "AlreadyInitialized";
};

const isNotYetInitialized = (error: unknown): boolean => {
    const details = errorDetails(error);
    return details?.code === 94 || details?.codeName === "NotYetInitialized";
};

const isTransientReplicaSetError = (error: unknown): boolean => {
    const details = errorDetails(error);
    const name = details?.name;
    const codeName = details?.codeName;
    return (
        name === "MongoNetworkError" ||
        name === "MongoServerSelectionError" ||
        codeName === "NotYetInitialized" ||
        codeName === "NodeNotFound" ||
        codeName === "NotWritablePrimary" ||
        codeName === "PrimarySteppedDown"
    );
};

const readReplicaSetConfig = async (connection: Connection): Promise<ReplicaSetConfig | undefined> => {
    const config = await connection.getClient().db("local").collection("system.replset").findOne({});
    if (!config) return undefined;
    if (!isReplicaSetConfig(config)) throw new Error("La configuration locale du replica set est invalide.");
    return config;
};

const reconfigureReplicaSet = async (admin: AdminDatabase, config: Record<string, unknown>): Promise<void> => {
    const deadline = Date.now() + PRIMARY_TIMEOUT_MS;
    let lastError: unknown;

    while (Date.now() < deadline) {
        try {
            await admin.command({ replSetReconfig: config, force: true });
            return;
        } catch (error) {
            if (!isNotYetInitialized(error)) throw error;
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
    }

    throw new Error("MongoDB n’a pas accepté la reconfiguration du replica set.", { cause: lastError });
};

const configureReplicaSet = async (connection: Connection, port: number): Promise<void> => {
    const admin = connection.getClient().db("admin");
    const host = `${HOST}:${port}`;
    let config = await readReplicaSetConfig(connection);
    if (!config) {
        try {
            await admin.command({
                replSetInitiate: {
                    _id: REPLICA_SET_NAME,
                    members: [{ _id: 0, host }],
                    writeConcernMajorityJournalDefault: true,
                    settings: { electionTimeoutMillis: 5000 },
                },
            });
        } catch (initError) {
            if (!isAlreadyInitialized(initError)) throw initError;
            try {
                config = await readReplicaSetConfig(connection);
            } catch (readError) {
                throw new AggregateError(
                    [initError, readError],
                    "Le replica set est déjà initialisé mais sa configuration ne peut pas être lue.",
                    { cause: readError },
                );
            }
            if (!config) {
                throw new Error("La configuration locale du replica set est introuvable.", { cause: initError });
            }
        }
    }

    if (config) {
        if (config._id !== REPLICA_SET_NAME) {
            throw new Error(`Le replica set existant "${config._id}" ne correspond pas à "${REPLICA_SET_NAME}".`);
        }
        if (config.members.length !== 1) {
            throw new Error(`Le replica set existant contient ${config.members.length} membres ; un seul est pris en charge.`);
        }
        const member = config.members[0];
        if (!member) throw new Error("La configuration du replica set ne contient aucun membre.");
        if (member.host !== host) {
            const { term: _term, replicaSetId: _replicaSetId, ...existingConfig } = config;
            await reconfigureReplicaSet(admin, {
                ...existingConfig,
                version: config.version + 1,
                members: config.members.map((existingMember) => ({ ...existingMember, host })),
            });
        }
    }

    await waitForPrimary(admin);
};

const waitForPrimary = async (admin: AdminDatabase): Promise<void> => {
    const deadline = Date.now() + PRIMARY_TIMEOUT_MS;
    let lastError: unknown;

    while (Date.now() < deadline) {
        try {
            const hello = await admin.command({ hello: 1 });
            if (hello.setName !== REPLICA_SET_NAME) {
                throw new Error(`MongoDB a rejoint le replica set inattendu "${hello.setName ?? "inconnu"}".`);
            }
            if (hello.isWritablePrimary) return;
        } catch (error) {
            if (!isTransientReplicaSetError(error)) throw error;
            lastError = error;
        }

        await new Promise((resolve) => setTimeout(resolve, 250));
    }

    throw new Error(`MongoDB n’a pas élu de primaire après ${PRIMARY_TIMEOUT_MS} ms.`, { cause: lastError });
};

export const startPersistentMongo = async ({ dbPath, port }: PersistentMongoOptions): Promise<PersistentMongo> => {
    await mkdir(dbPath, { recursive: true });

    const server = await MongoMemoryServer.create({
        instance: {
            dbPath,
            ip: HOST,
            port,
            portGeneration: false,
            replSet: REPLICA_SET_NAME,
            storageEngine: "wiredTiger",
        },
    });

    let connection: Connection | undefined;
    try {
        connection = await mongoose
            .createConnection(server.getUri("admin"), { directConnection: true, serverSelectionTimeoutMS: 10_000 })
            .asPromise();
        await configureReplicaSet(connection, port);
        await connection.close();
        connection = undefined;
    } catch (error) {
        const cleanupErrors: unknown[] = [];
        if (connection) {
            try {
                await connection.close();
            } catch (cleanupError) {
                cleanupErrors.push(cleanupError);
            }
        }
        try {
            await server.stop({ doCleanup: false });
        } catch (cleanupError) {
            cleanupErrors.push(cleanupError);
        }
        if (cleanupErrors.length > 0) {
            throw new AggregateError([error, ...cleanupErrors], "Le démarrage MongoDB et son nettoyage ont échoué.", {
                cause: error,
            });
        }
        throw new Error("Le démarrage du serveur MongoDB a échoué.", { cause: error });
    }

    let stopPromise: Promise<void> | undefined;
    return {
        uri: server.getUri(),
        stop: () => {
            stopPromise ??= server.stop({ doCleanup: false }).then(() => undefined);
            return stopPromise;
        },
    };
};
