import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { afterAll, describe, expect, it } from "vitest";
import { startPersistentMongo } from "../src/scripts/persistent-mongo.js";

const useMemoryServer = process.env.MONGODB_MEMORY_SERVER === "1";

const findAvailablePort = async (): Promise<number> => {
    const listener = createServer();
    await new Promise<void>((resolve, reject) => {
        listener.once("error", reject);
        listener.listen(0, "127.0.0.1", resolve);
    });
    const address = listener.address();
    if (!address || typeof address === "string") {
        await new Promise<void>((resolve) => listener.close(() => resolve()));
        throw new Error("Impossible de réserver un port local pour le test MongoDB.");
    }
    const { port } = address;
    await new Promise<void>((resolve, reject) => listener.close((error) => (error ? reject(error) : resolve())));
    return port;
};

describe.skipIf(!useMemoryServer)("MongoDB local persistant", () => {
    let dbPath: string | undefined;
    let activeServer: Awaited<ReturnType<typeof startPersistentMongo>> | undefined;
    let activeConnection: Awaited<ReturnType<typeof mongoose.createConnection>> | undefined;

    afterAll(async () => {
        await activeConnection?.close();
        await activeServer?.stop();
        if (dbPath) await rm(dbPath, { recursive: true, force: true });
    });

    it("réutilise le replica set après un changement de port sans perdre les données", async () => {
        dbPath = await mkdtemp(path.join(os.tmpdir(), "cms-auth-mongo-"));
        const firstPort = await findAvailablePort();
        activeServer = await startPersistentMongo({ dbPath, port: firstPort });
        try {
            activeConnection = await mongoose.createConnection(activeServer.uri, { directConnection: true }).asPromise();
            await activeConnection.collection("startup-check").insertOne({ marker: "persisted" });
            expect(
                (await activeConnection.getClient().db("admin").command({ hello: 1 })).isWritablePrimary,
            ).toBe(true);
            await activeConnection.close();
            activeConnection = undefined;
            await activeServer.stop();
            activeServer = undefined;

            let secondPort = await findAvailablePort();
            while (secondPort === firstPort) secondPort = await findAvailablePort();
            activeServer = await startPersistentMongo({ dbPath, port: secondPort });
            activeConnection = await mongoose.createConnection(activeServer.uri, { directConnection: true }).asPromise();
            expect(await activeConnection.collection("startup-check").findOne({ marker: "persisted" })).toEqual(
                expect.objectContaining({ marker: "persisted" }),
            );
            expect(
                (await activeConnection.getClient().db("admin").command({ hello: 1 })).isWritablePrimary,
            ).toBe(true);
        } finally {
            await activeConnection?.close();
            activeConnection = undefined;
            await activeServer?.stop();
            activeServer = undefined;
        }
    }, 120_000);
});
