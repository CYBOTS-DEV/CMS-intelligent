import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ConflictError, NotFoundError, UnauthorizedError, type Role } from "@cms-intelligent/shared";
import type { Site, SiteCreateInput, SiteKeyMaterial } from "../domain/content.js";
import type { SiteRepository } from "../repositories/ports.js";

const createKeyMaterial = (): { apiKey: string; material: SiteKeyMaterial } => {
    const keyId = randomBytes(9).toString("hex");
    const secret = randomBytes(32).toString("base64url");
    return {
        apiKey: `cms_live_${keyId}.${secret}`,
        material: { keyId, keyHash: createHash("sha256").update(secret).digest("hex") },
    };
};

const parseApiKey = (apiKey: string): { keyId: string; secret: string } | null => {
    const match = /^cms_live_([a-f\d]{18})\.([A-Za-z0-9_-]{43})$/.exec(apiKey);
    return match ? { keyId: match[1]!, secret: match[2]! } : null;
};

const hasDuplicateKeyError = (error: unknown): boolean =>
    typeof error === "object" && error !== null && "code" in error && error.code === 11000;

export class SiteService {
    constructor(
        private readonly repository: SiteRepository,
        private readonly keyFactory = createKeyMaterial,
    ) {}

    list(): Promise<Site[]> {
        return this.repository.list();
    }

    async create(input: SiteCreateInput, actorId: string, actorRole: Role): Promise<{ site: Site; apiKey: string }> {
        const { apiKey, material } = this.keyFactory();
        try {
            return { site: await this.repository.create(input, material, actorId, actorRole), apiKey };
        } catch (error) {
            if (hasDuplicateKeyError(error)) {
                throw new ConflictError("Un site avec ce slug existe déjà.", "SITE_SLUG_CONFLICT");
            }
            throw error;
        }
    }

    async rotateApiKey(id: string, actorId: string, actorRole: Role): Promise<{ site: Site; apiKey: string }> {
        const { apiKey, material } = this.keyFactory();
        const site = await this.repository.rotateApiKey(id, material, actorId, actorRole);
        if (!site) throw new NotFoundError("Site introuvable.");
        return { site, apiKey };
    }

    async revokeApiKey(id: string, actorId: string, actorRole: Role): Promise<void> {
        if (!(await this.repository.revokeApiKey(id, actorId, actorRole))) throw new NotFoundError("Site introuvable.");
    }

    async setActive(id: string, isActive: boolean, actorId: string, actorRole: Role): Promise<Site> {
        const site = await this.repository.setActive(id, isActive, actorId, actorRole);
        if (!site) throw new NotFoundError("Site introuvable.");
        return site;
    }

    async authenticate(apiKey: string | undefined): Promise<Site> {
        const parsed = apiKey ? parseApiKey(apiKey) : null;
        if (!parsed) throw new UnauthorizedError("Clé API invalide.", "INVALID_SITE_API_KEY");

        const record = await this.repository.findByApiKeyId(parsed.keyId);
        if (!record?.isActive || !record.apiKeyHash) {
            throw new UnauthorizedError("Clé API invalide.", "INVALID_SITE_API_KEY");
        }

        const candidateHash = createHash("sha256").update(parsed.secret).digest();
        const storedHash = Buffer.from(record.apiKeyHash, "hex");
        if (storedHash.length !== candidateHash.length || !timingSafeEqual(storedHash, candidateHash)) {
            throw new UnauthorizedError("Clé API invalide.", "INVALID_SITE_API_KEY");
        }

        return {
            id: record.id,
            name: record.name,
            slug: record.slug,
            isActive: record.isActive,
            apiKeyActive: record.apiKeyActive,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt,
        };
    }
}
