import { isValidObjectId } from "mongoose";
import type { NewUser, Role, User, UserWithPassword } from "../../domain/user.js";
import type { UserRepository } from "../ports.js";
import { AdminBootstrapModel } from "./admin-bootstrap.model.js";
import { UserModel, type UserDocument } from "./user.model.js";

const toUser = (doc: UserDocument & { createdAt?: Date; updatedAt?: Date }): User => ({
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    role: doc.role,
    isActive: doc.isActive,
    createdAt: doc.createdAt ?? new Date(0),
    updatedAt: doc.updatedAt ?? new Date(0),
});

export class MongoUserRepository implements UserRepository {
    async findById(id: string): Promise<User | null> {
        if (!isValidObjectId(id)) return null;
        const doc = await UserModel.findById(id).lean<UserDocument>();
        return doc ? toUser(doc) : null;
    }

    async findByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
        // Défense en profondeur : seule une chaîne est acceptée (aucun opérateur Mongo injecté), avec $eq explicite.
        if (typeof email !== "string") return null;
        const doc = await UserModel.findOne({ email: { $eq: email } }).select("+password").lean<UserDocument>();
        return doc ? { ...toUser(doc), passwordHash: doc.password } : null;
    }

    async existsByEmail(email: string): Promise<boolean> {
        if (typeof email !== "string") return false;
        return (await UserModel.exists({ email: { $eq: email } })) !== null;
    }

    countByRole(role: Role): Promise<number> {
        return UserModel.countDocuments({ role: { $eq: role } });
    }

    async create(user: NewUser): Promise<User> {
        const doc = await UserModel.create({
            name: user.name,
            email: user.email,
            password: user.passwordHash,
            role: user.role,
        });
        return toUser(doc.toObject() as UserDocument);
    }

    async createInitialAdmin(user: NewUser): Promise<User | null> {
        let created: User | null = null;
        try {
            await UserModel.db.transaction(async (session) => {
                if (await UserModel.exists({ role: { $eq: "admin" } }).session(session)) return;
                await AdminBootstrapModel.create([{ _id: "initial-admin" }], { session });
                const [doc] = await UserModel.create(
                    [{
                        name: user.name,
                        email: user.email,
                        password: user.passwordHash,
                        role: "admin",
                    }],
                    { session },
                );
                if (!doc) throw new Error("MongoDB did not return the initial administrator.");
                created = toUser(doc.toObject() as UserDocument);
            });
        } catch (error) {
            if (isDuplicateBootstrapClaim(error)) return null;
            throw error;
        }
        return created;
    }

    async list(): Promise<User[]> {
        const docs = await UserModel.find().sort({ createdAt: 1 }).lean<UserDocument[]>();
        return docs.map(toUser);
    }
}

const isDuplicateBootstrapClaim = (error: unknown): boolean => {
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) return false;
    return AdminBootstrapModel.collection.collectionName === "admin_bootstrap_claims" &&
        JSON.stringify("keyPattern" in error ? error.keyPattern : {}) === JSON.stringify({ _id: 1 });
};
