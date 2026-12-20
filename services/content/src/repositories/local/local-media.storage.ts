import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AllowedImageType, MediaStorage } from "../../domain/media.js";

const EXTENSIONS: Record<AllowedImageType, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
};

const mediaPath = (directory: string, id: string, mimeType: AllowedImageType): string => {
    if (!/^[a-f\d-]{36}$/i.test(id)) throw new Error("Invalid internal media identifier.");
    return path.join(directory, `${id}.${EXTENSIONS[mimeType]}`);
};

export class LocalMediaStorage implements MediaStorage {
    private readonly directory: string;

    constructor(directory: string) {
        this.directory = path.resolve(directory);
    }

    async write(id: string, mimeType: AllowedImageType, bytes: Buffer): Promise<void> {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        await writeFile(mediaPath(this.directory, id, mimeType), bytes, { flag: "wx", mode: 0o600 });
    }

    read(id: string, mimeType: AllowedImageType): Promise<Buffer> {
        return readFile(mediaPath(this.directory, id, mimeType));
    }

    async delete(id: string, mimeType: AllowedImageType): Promise<void> {
        try {
            await unlink(mediaPath(this.directory, id, mimeType));
        } catch (error) {
            if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return;
            throw error;
        }
    }
}
