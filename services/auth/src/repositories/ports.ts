import type { NewRefreshToken, NewUser, RefreshTokenRecord, Role, User, UserWithPassword } from "../domain/user.js";

/**
 * Ports de persistance (pattern Repository). Le service métier ne dépend que de ces
 * interfaces ; les implémentations MongoDB et mémoire sont injectées (DIP).
 */
export interface UserRepository {
    findById(id: string): Promise<User | null>;
    findByEmailWithPassword(email: string): Promise<UserWithPassword | null>;
    existsByEmail(email: string): Promise<boolean>;
    countByRole(role: Role): Promise<number>;
    create(user: NewUser): Promise<User>;
    createInitialAdmin(user: NewUser): Promise<User | null>;
    list(): Promise<User[]>;
}

export interface RefreshTokenRepository {
    create(token: NewRefreshToken): Promise<RefreshTokenRecord>;
    findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
    /**
     * Révoque le jeton uniquement s'il est encore actif (opération atomique).
     * Retourne false si un autre appel l'a déjà consommé : cela signale une réutilisation.
     */
    revokeIfActive(id: string, replacedByHash: string | null): Promise<boolean>;
    revokeFamily(familyId: string): Promise<void>;
    revokeAllForUser(userId: string): Promise<void>;
}
