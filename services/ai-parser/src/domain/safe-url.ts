import { LIMITS } from "./limits.js";

/** Caractère d'URL autorisé : ni espace, ni caractère de contrôle, ni barre oblique inverse. */
const C = String.raw`[^\s\x00-\x1f\x7f\\]`;

/**
 * URL « sûre » pour un contenu éditable (liens et images) :
 *  - http(s), mailto: et tel: ;
 *  - ancre (#section), chemin absolu (/page) — mais pas « // » (relatif au protocole) ;
 *  - chemin relatif sans schéma (page.html, ./img.png).
 * Tout autre schéma (javascript:, data:, vbscript:, file:…) est refusé, de même que les
 * espaces et caractères de contrôle qui permettent de déguiser un schéma.
 * Le motif est partagé par Zod (validation serveur) et par le JSON Schema produit (Ajv, flag « u »).
 */
export const SAFE_URL_PATTERN = new RegExp(
    String.raw`^(?:(?:https?:\/\/|mailto:|tel:)${C}+|#${C}*|\/(?![\/\\])${C}*|(?![A-Za-z][A-Za-z0-9+.\-]*:)[^\s\x00-\x1f\x7f\\\/#]${C}*)$`,
    "u",
);

export const isSafeUrl = (value: string): boolean =>
    value.length > 0 && value.length <= LIMITS.urlMaxLength && SAFE_URL_PATTERN.test(value);
