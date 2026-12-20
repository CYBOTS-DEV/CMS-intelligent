import { randomUUID } from "node:crypto";
import { NotFoundError, ValidationError, type Role } from "@cms-intelligent/shared";
import type { AllowedImageType, Media, MediaRepository, MediaStorage } from "../domain/media.js";
import type { SiteRepository } from "../repositories/ports.js";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const SIGNATURES: Record<AllowedImageType, (bytes: Buffer) => boolean> = {
    "image/png": (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/jpeg": (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    "image/webp": (bytes) =>
        bytes.length >= 12 &&
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP",
};

const isAllowedImageType = (value: string): value is AllowedImageType => value in SIGNATURES;

export class MediaService {
    constructor(
        private readonly repository: MediaRepository,
        private readonly storage: MediaStorage,
        private readonly sites: SiteRepository,
    ) {}

    async upload(siteId: string, mimeType: string, bytes: Buffer, createdBy: string, actorRole: Role): Promise<Media> {
        if (!isAllowedImageType(mimeType)) {
            throw new ValidationError({ file: ["Seuls les fichiers PNG, JPEG et WebP sont autorisés."] });
        }
        if (bytes.length === 0 || bytes.length > MAX_MEDIA_BYTES) {
            throw new ValidationError({ file: [`La taille doit être comprise entre 1 et ${MAX_MEDIA_BYTES} octets.`] });
        }
        if (!SIGNATURES[mimeType](bytes)) {
            throw new ValidationError({ file: ["Le contenu du fichier ne correspond pas à son type MIME."] });
        }
        const site = await this.sites.findById(siteId);
        if (!site?.isActive) {
            throw new ValidationError({ siteId: ["Le site associé est introuvable ou inactif."] });
        }

        const mediaId = randomUUID();
        await this.storage.write(mediaId, mimeType, bytes);
        try {
            return await this.repository.create({
                mediaId,
                siteId,
                mimeType,
                size: bytes.length,
                createdBy,
                actorRole,
            });
        } catch (error) {
            try {
                await this.storage.delete(mediaId, mimeType);
            } catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    "Media metadata creation and file cleanup both failed.",
                    { cause: cleanupError },
                );
            }
            throw error;
        }
    }

    async read(siteId: string, mediaId: string): Promise<{ media: Media; bytes: Buffer }> {
        const media = await this.repository.findByIdForSite(mediaId, siteId);
        if (!media) throw new NotFoundError("Média introuvable.");
        return { media, bytes: await this.storage.read(media.id, media.mimeType) };
    }
}
