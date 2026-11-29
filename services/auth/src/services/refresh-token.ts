import { createHash, randomBytes, randomUUID } from "node:crypto";

/** Jeton de rafraîchissement opaque (256 bits) ; seule son empreinte est stockée. */
export const generateRefreshToken = (): string => randomBytes(32).toString("base64url");

export const hashRefreshToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export const newFamilyId = (): string => randomUUID();
