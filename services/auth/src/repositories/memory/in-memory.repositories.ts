import { randomUUID } from "node:crypto";
import type { NewRefreshToken, NewUser, RefreshTokenRecord, Role, User, UserWithPassword } from "../../domain/user.js";
import type { RefreshTokenRepository, UserRepository } from "../ports.js";

/** Implémentations en mémoire : tests automatisés uniquement (aucune persistance). */
export class InMemoryUserRepository implements UserRepository {
    private readonly users = new Map<string, UserWithPassword>();

    async findById(id: string): Promise<User | null> {
        const user = this.users.get(id);
        return user ? strip(user) : null;
    }

    async findByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
        return [...this.users.values()].find((u) => u.email === email) ?? null;
    }

    async existsByEmail(email: string): Promise<boolean> {
        return [...this.users.values()].some((u) => u.email === email);
    }

    async countByRole(role: Role): Promise<number> {
        return [...this.users.values()].filter((u) => u.role === role).length;
    }

    async create(input: NewUser): Promise<User> {
        const now = new Date();
        const user: UserWithPassword = { id: randomUUID(), isActive: true, createdAt: now, updatedAt: now, ...input };
        this.users.set(user.id, user);
        return strip(user);
    }

    async createInitialAdmin(input: NewUser): Promise<User | null> {
        if ([...this.users.values()].some((user) => user.role === "admin")) return null;
        return this.create({ ...input, role: "admin" });
    }

    async list(): Promise<User[]> {
        return [...this.users.values()].map(strip);
    }

    /** Aide aux tests : désactiver un compte. */
    setActive(id: string, isActive: boolean): void {
        const user = this.users.get(id);
        if (user) user.isActive = isActive;
    }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
    readonly tokens = new Map<string, RefreshTokenRecord>();

    async create(token: NewRefreshToken): Promise<RefreshTokenRecord> {
        const record: RefreshTokenRecord = {
            ...token,
            id: randomUUID(),
            revokedAt: null,
            replacedByHash: null,
            createdAt: new Date(),
        };
        this.tokens.set(record.id, record);
        return { ...record };
    }

    async findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
        const found = [...this.tokens.values()].find((t) => t.tokenHash === tokenHash);
        return found ? { ...found } : null;
    }

    async revokeIfActive(id: string, replacedByHash: string | null): Promise<boolean> {
        const token = this.tokens.get(id);
        if (!token || token.revokedAt) return false;
        token.revokedAt = new Date();
        token.replacedByHash = replacedByHash;
        return true;
    }

    async revokeFamily(familyId: string): Promise<void> {
        for (const t of this.tokens.values()) if (t.familyId === familyId && !t.revokedAt) t.revokedAt = new Date();
    }

    async revokeAllForUser(userId: string): Promise<void> {
        for (const t of this.tokens.values()) if (t.userId === userId && !t.revokedAt) t.revokedAt = new Date();
    }
}

function strip({ passwordHash: _ignored, ...user }: UserWithPassword): User {
    return user;
}
