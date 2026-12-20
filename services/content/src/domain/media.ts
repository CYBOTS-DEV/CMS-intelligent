import type { Role } from "@cms-intelligent/shared";

export type AllowedImageType = "image/png" | "image/jpeg" | "image/webp";

export interface Media {
    id: string;
    siteId: string;
    mimeType: AllowedImageType;
    size: number;
    createdBy: string;
    createdAt: Date;
}

export interface NewMedia {
    mediaId: string;
    siteId: string;
    mimeType: AllowedImageType;
    size: number;
    createdBy: string;
    actorRole: Role;
}

export interface MediaRepository {
    create(input: NewMedia): Promise<Media>;
    findByIdForSite(id: string, siteId: string): Promise<Media | null>;
    deleteById(id: string): Promise<void>;
}

export interface MediaStorage {
    write(id: string, mimeType: AllowedImageType, bytes: Buffer): Promise<void>;
    read(id: string, mimeType: AllowedImageType): Promise<Buffer>;
    delete(id: string, mimeType: AllowedImageType): Promise<void>;
}
