/**
 * Prépare les fichiers .env des services pour le développement local :
 *  - crée un .env manquant à partir de .env.example ;
 *  - remplace UNIQUEMENT les secrets encore à leur valeur d'exemple (« remplacer-par-… ») ;
 *  - garde JWT_ACCESS_SECRET identique dans auth, ai-parser et content.
 * Les autres valeurs ne sont jamais modifiées et aucun secret n'est affiché.
 *
 * Usage : pnpm setup:env
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVICES = ["gateway", "auth", "ai-parser", "content"];
const JWT_SERVICES = ["auth", "ai-parser", "content"];
const SECRET_KEYS = ["JWT_ACCESS_SECRET", "CSRF_SECRET"];

const secret = () => randomBytes(48).toString("base64url");
const isPlaceholder = (value) => value === undefined || value === "" || value.startsWith("remplacer-par");
const readValue = (content, key) => content.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim();

const files = new Map();
for (const service of SERVICES) {
    const dir = path.join(root, "services", service);
    const target = path.join(dir, ".env");
    const created = !existsSync(target);
    const content = readFileSync(created ? path.join(dir, ".env.example") : target, "utf8");
    files.set(service, { target, created, content });
}

// Secret JWT commun : on réutilise une valeur réelle déjà présente, sinon on en génère une.
const realJwt = [...new Set(
    JWT_SERVICES.map((s) => readValue(files.get(s).content, "JWT_ACCESS_SECRET")).filter((v) => !isPlaceholder(v)),
)];
if (realJwt.length > 1) {
    console.error("JWT_ACCESS_SECRET a des valeurs réelles différentes selon les services : corrigez à la main.");
    process.exit(1);
}
const values = { JWT_ACCESS_SECRET: realJwt[0] ?? secret(), CSRF_SECRET: secret() };

for (const [service, file] of files) {
    const replaced = [];
    const content = file.content.replace(/^([A-Z_]+)=(.*)$/gm, (line, key, value) => {
        if (!SECRET_KEYS.includes(key) || !isPlaceholder(value.trim())) return line;
        replaced.push(key);
        return `${key}=${values[key]}`;
    });
    if (file.created || replaced.length > 0) writeFileSync(file.target, content, "utf8");
    const status = file.created ? "créé" : replaced.length > 0 ? "complété" : "inchangé";
    const detail = replaced.length > 0 ? ` (secrets générés, non affichés : ${replaced.join(", ")})` : "";
    console.log(`services/${service}/.env ${status}${detail}`);
}
