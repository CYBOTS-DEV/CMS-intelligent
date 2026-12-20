/**
 * Tests d'intégration des repositories Mongo, contre une VRAIE base MongoDB.
 * Désactivés par défaut. Pour les lancer :
 *   - MONGODB_TEST_URI=mongodb://127.0.0.1:27017/cms_auth_test  (base jetable, elle est vidée), ou
 *   - MONGODB_MEMORY_SERVER=1  (mongodb-memory-server télécharge un binaire mongod au premier lancement).
 */
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoRefreshTokenRepository } from "../src/repositories/mongo/mongo-refresh-token.repository.js";
import { MongoUserRepository } from "../src/repositories/mongo/mongo-user.repository.js";

const explicitUri = process.env.MONGODB_TEST_URI;
const useMemoryServer = process.env.MONGODB_MEMORY_SERVER === "1";

describe.skipIf(!explicitUri && !useMemoryServer)("Repositories Mongo (intégration)", () => {
    let stop: (() => Promise<void>) | undefined;
    const users = new MongoUserRepository();
    const tokens = new MongoRefreshTokenRepository();

    beforeAll(async () => {
        let uri = explicitUri;
        if (!uri) {
            const { MongoMemoryReplSet } = await import("mongodb-memory-server");
            const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
            uri = server.getUri("cms_auth_test");
            stop = async () => void (await server.stop());
        }
        await mongoose.connect(uri);
        await mongoose.syncIndexes();
    }, 120_000);

    beforeEach(async () => {
        await mongoose.connection.db?.dropDatabase();
        await mongoose.syncIndexes();
    });

    afterAll(async () => {
        await mongoose.disconnect();
        await stop?.();
    });

    it("crée et relit un utilisateur sans exposer le hash par défaut", async () => {
        const created = await users.create({ name: "Test", email: "t@example.test", passwordHash: "h", role: "editor" });
        const found = await users.findById(created.id);
        expect(found).toMatchObject({ email: "t@example.test", role: "editor", isActive: true });
        expect(JSON.stringify(found)).not.toContain('"h"');
        expect((await users.findByEmailWithPassword("t@example.test"))?.passwordHash).toBe("h");
        expect(await users.countByRole("editor")).toBe(1);
    });

    it("garantit l'unicité de l'e-mail", async () => {
        await users.create({ name: "A", email: "dup@example.test", passwordHash: "h", role: "user" });
        await expect(
            users.create({ name: "B", email: "dup@example.test", passwordHash: "h", role: "user" }),
        ).rejects.toBeDefined();
    });

    it("crée un seul administrateur lors d'amorçages Mongo concurrents", async () => {
        const results = await Promise.all([
            users.createInitialAdmin({
                name: "Admin 1",
                email: "bootstrap-1@example.test",
                passwordHash: "hash-1",
                role: "admin",
            }),
            users.createInitialAdmin({
                name: "Admin 2",
                email: "bootstrap-2@example.test",
                passwordHash: "hash-2",
                role: "admin",
            }),
        ]);
        expect(results.filter(Boolean)).toHaveLength(1);
        expect(await users.countByRole("admin")).toBe(1);
    });

    it("n'accepte pas d'opérateur Mongo injecté dans l'e-mail", async () => {
        await users.create({ name: "A", email: "a@example.test", passwordHash: "h", role: "user" });
        const injected = { $ne: "" } as unknown as string;
        expect(await users.findByEmailWithPassword(injected)).toBeNull();
    });

    it("revokeIfActive est atomique : un seul consommateur gagne", async () => {
        const user = await users.create({ name: "A", email: "a@example.test", passwordHash: "h", role: "user" });
        const record = await tokens.create({
            userId: user.id,
            familyId: "f1",
            tokenHash: "hash1",
            expiresAt: new Date(Date.now() + 60_000),
        });
        const results = await Promise.all([tokens.revokeIfActive(record.id, "n1"), tokens.revokeIfActive(record.id, "n2")]);
        expect(results.filter(Boolean)).toHaveLength(1);
        await tokens.create({ userId: user.id, familyId: "f1", tokenHash: "hash2", expiresAt: new Date(Date.now() + 60_000) });
        await tokens.revokeFamily("f1");
        expect((await tokens.findByHash("hash2"))?.revokedAt).toBeInstanceOf(Date);
    });
});