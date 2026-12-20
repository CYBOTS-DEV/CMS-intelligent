import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
    type AuthenticatedUser,
} from "@cms-intelligent/shared";
import type {
    Content,
    ContentRevision,
    ContentSnapshot,
    PublicContent,
    Site,
    UpdateContentInput,
} from "../domain/content.js";
import { JsonSchemaValidator } from "../domain/json-schema.validator.js";
import type { ContentRepository, SiteRepository } from "../repositories/ports.js";

export class ContentService {
    constructor(
        private readonly repository: ContentRepository,
        private readonly sites: SiteRepository,
        private readonly schemaValidator = new JsonSchemaValidator(),
    ) {}

    list(user: AuthenticatedUser): Promise<Content[]> {
        return this.repository.list(this.ownerId(user));
    }

    async get(id: string, user: AuthenticatedUser): Promise<Content> {
        const content = await this.repository.findById(id, this.ownerId(user));
        if (!content) throw new NotFoundError("Contenu introuvable.");
        return content;
    }

    async getRevisions(id: string, user: AuthenticatedUser): Promise<ContentRevision[]> {
        const content = await this.repository.findById(id, this.ownerId(user));
        if (!content) throw new NotFoundError("Contenu introuvable.");
        return this.repository.listRevisions(content.id);
    }

    async create(input: ContentSnapshot, user: AuthenticatedUser): Promise<Content> {
        this.schemaValidator.validate(input.jsonSchema, input.data);
        await this.validateSite(input.siteId);
        return this.repository.create(input, user.id, user.role);
    }

    async update(id: string, input: UpdateContentInput, user: AuthenticatedUser): Promise<Content> {
        this.schemaValidator.validate(input.jsonSchema, input.data);
        await this.validateSite(input.siteId);
        const { expectedVersion, ...snapshot } = input;
        const result = await this.repository.update(
            id,
            this.ownerId(user),
            expectedVersion,
            snapshot,
            user.id,
            user.role,
        );
        if (result.kind === "not_found") throw new NotFoundError("Contenu introuvable.");
        if (result.kind === "version_conflict") {
            throw new ConflictError("Le contenu a été modifié. Rechargez-le avant de réessayer.", "CONTENT_VERSION_CONFLICT");
        }
        return result.content;
    }

    async publish(id: string, expectedVersion: number, user: AuthenticatedUser): Promise<Content> {
        const content = await this.get(id, user);
        if (!content.siteId) {
            throw new ValidationError({ siteId: ["Associez ce contenu à un site avant publication."] });
        }
        await this.validateSite(content.siteId);
        const result = await this.repository.publish(
            id,
            this.ownerId(user),
            expectedVersion,
            new Date(),
            user.id,
            user.role,
        );
        if (result.kind === "not_found") throw new NotFoundError("Contenu introuvable.");
        if (result.kind === "version_conflict") {
            throw new ConflictError("Le contenu a été modifié. Rechargez-le avant de le publier.", "CONTENT_VERSION_CONFLICT");
        }
        return result.content;
    }

    async unpublish(id: string, user: AuthenticatedUser): Promise<Content> {
        const content = await this.repository.unpublish(id, this.ownerId(user), user.id, user.role);
        if (!content) throw new NotFoundError("Contenu introuvable.");
        return content;
    }

    async listPublished(site: Site, type: string | undefined, page: number, limit: number) {
        const result = await this.repository.listPublished(site.id, type, (page - 1) * limit, limit);
        return {
            contents: result.contents,
            pagination: { page, limit, total: result.total, pages: Math.ceil(result.total / limit) },
        };
    }

    async getPublished(site: Site, id: string): Promise<PublicContent> {
        const content = await this.repository.findPublished(site.id, id);
        if (!content) throw new NotFoundError("Contenu publié introuvable.");
        return content;
    }

    async delete(id: string, user: AuthenticatedUser): Promise<void> {
        const deleted = await this.repository.delete(id, this.ownerId(user), user.id, user.role);
        if (!deleted) throw new NotFoundError("Contenu introuvable.");
    }

    private ownerId(user: AuthenticatedUser): string | undefined {
        if (user.role === "admin") return undefined;
        if (user.role === "editor") return user.id;
        throw new ForbiddenError();
    }

    private async validateSite(siteId: string | undefined): Promise<void> {
        if (!siteId) return;
        const site = await this.sites.findById(siteId);
        if (!site?.isActive) {
            throw new ValidationError({ siteId: ["Le site associé est introuvable ou inactif."] });
        }
    }
}
