import {
    type AccessTokenService,
    ConflictError,
    ForbiddenError,
    type Logger,
    UnauthorizedError,
} from "@cms-intelligent/shared";
import { toPublicUser, type PublicUser, type Role } from "../domain/user.js";
import type { CreateUserInput, LoginInput, RegisterInput } from "../domain/auth.schemas.js";
import type { RefreshTokenRepository, UserRepository } from "../repositories/ports.js";
import type { PasswordHasher } from "./password-hasher.js";
import { generateRefreshToken, hashRefreshToken, newFamilyId } from "./refresh-token.js";

export interface AuthServiceDeps {
    users: UserRepository;
    refreshTokens: RefreshTokenRepository;
    hasher: PasswordHasher;
    accessTokens: AccessTokenService;
    refreshTokenTtlMs: number;
    logger: Logger;
    now?: () => Date;
}

export interface ClientMeta {
    ip?: string;
    userAgent?: string;
}

export interface Session {
    user: PublicUser;
    accessToken: string;
    accessTokenExpiresIn: number;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
}

const INVALID_CREDENTIALS = "Identifiants incorrects.";
const INVALID_REFRESH = "Session expirée ou invalide. Veuillez vous reconnecter.";

/**
 * Logique métier d'authentification. Toutes les dépendances sont injectées
 * (repositories, hachage, jetons, horloge) : testable sans base ni réseau.
 */
export class AuthService {
    private dummyHash?: Promise<string>;
    private readonly now: () => Date;

    constructor(private readonly deps: AuthServiceDeps) {
        this.now = deps.now ?? (() => new Date());
    }

    /** Inscription publique : le rôle est toujours « user ». */
    register(input: RegisterInput): Promise<PublicUser> {
        return this.createAccount({ ...input, role: "user" });
    }

    /** Création d'un compte avec rôle explicite (réservée aux administrateurs). */
    createUser(input: CreateUserInput): Promise<PublicUser> {
        return this.createAccount(input);
    }

    /**
     * Amorçage du premier administrateur : refusé dès qu'un administrateur existe.
     */
    async bootstrapAdmin(input: RegisterInput): Promise<PublicUser> {
        if (await this.deps.users.existsByEmail(input.email)) {
            throw new ConflictError("Cette adresse e-mail est déjà utilisée.", "EMAIL_ALREADY_USED");
        }
        const passwordHash = await this.deps.hasher.hash(input.password);
        const user = await this.deps.users.createInitialAdmin({
            name: input.name,
            email: input.email,
            passwordHash,
            role: "admin",
        });
        if (!user) {
            throw new ConflictError("Un administrateur existe déjà.", "ADMIN_ALREADY_EXISTS");
        }
        this.deps.logger.info("Compte créé", { userId: user.id, role: user.role });
        return toPublicUser(user);
    }

    async login(input: LoginInput, meta: ClientMeta = {}): Promise<Session> {
        const user = await this.deps.users.findByEmailWithPassword(input.email);
        if (!user) {
            // Comparaison factice : temps de réponse homogène (pas d'énumération de comptes).
            await this.deps.hasher.verify(input.password, await this.getDummyHash());
            throw new UnauthorizedError(INVALID_CREDENTIALS, "INVALID_CREDENTIALS");
        }
        const valid = await this.deps.hasher.verify(input.password, user.passwordHash);
        if (!valid) throw new UnauthorizedError(INVALID_CREDENTIALS, "INVALID_CREDENTIALS");
        if (!user.isActive) throw new ForbiddenError("Ce compte est désactivé.", "ACCOUNT_DISABLED");

        this.deps.logger.info("Connexion réussie", { userId: user.id });
        return this.openSession(user.id, user.role, toPublicUser(user), newFamilyId(), meta);
    }

    /**
     * Rotation : chaque refresh token n'est utilisable qu'une fois. La présentation d'un
     * jeton déjà consommé (vol probable) révoque toute la famille de la session.
     */
    async refresh(rawToken: string | undefined, meta: ClientMeta = {}): Promise<Session> {
        if (!rawToken) throw new UnauthorizedError(INVALID_REFRESH, "MISSING_REFRESH_TOKEN");
        const record = await this.deps.refreshTokens.findByHash(hashRefreshToken(rawToken));
        if (!record) throw new UnauthorizedError(INVALID_REFRESH, "INVALID_REFRESH_TOKEN");

        if (record.revokedAt) {
            await this.deps.refreshTokens.revokeFamily(record.familyId);
            this.deps.logger.warn("Réutilisation d'un refresh token révoqué : famille révoquée", {
                userId: record.userId,
                familyId: record.familyId,
            });
            throw new UnauthorizedError(INVALID_REFRESH, "REFRESH_TOKEN_REUSED");
        }
        if (record.expiresAt.getTime() <= this.now().getTime()) {
            await this.deps.refreshTokens.revokeFamily(record.familyId);
            throw new UnauthorizedError(INVALID_REFRESH, "REFRESH_TOKEN_EXPIRED");
        }

        const user = await this.deps.users.findById(record.userId);
        if (!user || !user.isActive) {
            await this.deps.refreshTokens.revokeFamily(record.familyId);
            throw new UnauthorizedError(INVALID_REFRESH, "ACCOUNT_UNAVAILABLE");
        }

        const nextRaw = generateRefreshToken();
        const consumed = await this.deps.refreshTokens.revokeIfActive(record.id, hashRefreshToken(nextRaw));
        if (!consumed) {
            await this.deps.refreshTokens.revokeFamily(record.familyId);
            throw new UnauthorizedError(INVALID_REFRESH, "REFRESH_TOKEN_REUSED");
        }
        return this.openSession(user.id, user.role, toPublicUser(user), record.familyId, meta, nextRaw);
    }

    /** Déconnexion : révoque toute la session (famille du jeton). Idempotent. */
    async logout(rawToken: string | undefined): Promise<void> {
        if (!rawToken) return;
        const record = await this.deps.refreshTokens.findByHash(hashRefreshToken(rawToken));
        if (record) await this.deps.refreshTokens.revokeFamily(record.familyId);
    }

    /** Révocation de toutes les sessions d'un utilisateur. */
    revokeAllSessions(userId: string): Promise<void> {
        return this.deps.refreshTokens.revokeAllForUser(userId);
    }

    async getActiveUser(userId: string): Promise<PublicUser> {
        const user = await this.deps.users.findById(userId);
        if (!user || !user.isActive) {
            throw new UnauthorizedError("Utilisateur introuvable ou désactivé.", "ACCOUNT_UNAVAILABLE");
        }
        return toPublicUser(user);
    }

    async listUsers(): Promise<(PublicUser & { isActive: boolean; createdAt: Date })[]> {
        const users = await this.deps.users.list();
        return users.map((u) => ({ ...toPublicUser(u), isActive: u.isActive, createdAt: u.createdAt }));
    }

    private async createAccount(input: RegisterInput & { role: Role }): Promise<PublicUser> {
        if (await this.deps.users.existsByEmail(input.email)) {
            throw new ConflictError("Cette adresse e-mail est déjà utilisée.", "EMAIL_ALREADY_USED");
        }
        const passwordHash = await this.deps.hasher.hash(input.password);
        const user = await this.deps.users.create({
            name: input.name,
            email: input.email,
            passwordHash,
            role: input.role,
        });
        this.deps.logger.info("Compte créé", { userId: user.id, role: user.role });
        return toPublicUser(user);
    }

    private async openSession(
        userId: string,
        role: Role,
        user: PublicUser,
        familyId: string,
        meta: ClientMeta,
        rawToken = generateRefreshToken(),
    ): Promise<Session> {
        const refreshTokenExpiresAt = new Date(this.now().getTime() + this.deps.refreshTokenTtlMs);
        await this.deps.refreshTokens.create({
            userId,
            familyId,
            tokenHash: hashRefreshToken(rawToken),
            expiresAt: refreshTokenExpiresAt,
            ...(meta.ip ? { ip: meta.ip } : {}),
            ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 256) } : {}),
        });
        return {
            user,
            accessToken: this.deps.accessTokens.sign({ id: userId, role }),
            accessTokenExpiresIn: this.deps.accessTokens.ttlSeconds,
            refreshToken: rawToken,
            refreshTokenExpiresAt,
        };
    }

    private getDummyHash(): Promise<string> {
        this.dummyHash ??= this.deps.hasher.hash("timing-equalization-placeholder");
        return this.dummyHash;
    }
}
