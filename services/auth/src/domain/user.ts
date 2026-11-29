import type { Role } from "@cms-intelligent/shared";

export type { Role };

export interface User {
    id: string;
    name: string;
    email: string;
    role: Role;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface UserWithPassword extends User {
    passwordHash: string;
}

export interface NewUser {
    name: string;
    email: string;
    passwordHash: string;
    role: Role;
}

/** Représentation publique (jamais de hash de mot de passe). */
export interface PublicUser {
    id: string;
    name: string;
    email: string;
    role: Role;
}

export const toPublicUser = (user: User): PublicUser => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
});

export interface RefreshTokenRecord {
    id: string;
    userId: string;
    /** Toutes les rotations d'une même session partagent la même famille. */
    familyId: string;
    /** Empreinte SHA-256 : le jeton brut n'est jamais stocké. */
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedByHash: string | null;
    createdAt: Date;
    userAgent?: string;
    ip?: string;
}

export type NewRefreshToken = Omit<RefreshTokenRecord, "id" | "revokedAt" | "replacedByHash" | "createdAt">;
