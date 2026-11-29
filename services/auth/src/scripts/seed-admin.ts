/**
 * Création du premier administrateur (aucun compte admin par défaut, aucun secret codé en dur).
 *
 *   pnpm seed:admin
 *
 * Lit ADMIN_EMAIL et ADMIN_NAME dans services/auth/.env, puis demande le mot de passe
 * de façon masquée. ADMIN_PASSWORD (variable d'environnement) n'est prévu que pour une
 * automatisation ; ne le laissez pas dans un fichier. Refuse si un administrateur existe déjà.
 */
import "dotenv/config";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { AppError } from "@cms-intelligent/shared";
import { loadEnv } from "../config/env.js";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { createContainer } from "../container.js";
import { registerSchema } from "../domain/auth.schemas.js";

const askHidden = (question: string): Promise<string> =>
    new Promise((resolve) => {
        let muted = false;
        const output = new Writable({
            write(chunk, _encoding, callback) {
                if (!muted) process.stdout.write(chunk);
                callback();
            },
        });
        const rl = createInterface({ input: process.stdin, output, terminal: true });
        process.stdout.write(question);
        muted = true;
        rl.question("", (answer) => {
            rl.close();
            process.stdout.write("\n");
            resolve(answer);
        });
    });

const main = async (): Promise<void> => {
    const env = loadEnv();
    const { auth, logger } = createContainer(env);

    const password =
        process.env.ADMIN_PASSWORD ?? (await askHidden("Mot de passe du premier administrateur (12 à 72 caractères) : "));
    const input = registerSchema.safeParse({
        name: process.env.ADMIN_NAME ?? "Administrateur",
        email: process.env.ADMIN_EMAIL,
        password,
    });
    if (!input.success) {
        console.error("Données invalides :", input.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; "));
        process.exitCode = 1;
        return;
    }

    await connectDatabase(env.MONGODB_URI, logger);
    try {
        const admin = await auth.bootstrapAdmin(input.data);
        console.log(`Administrateur créé : ${admin.email}`);
    } catch (error) {
        if (error instanceof AppError) {
            console.error(error.message);
            process.exitCode = 1;
        } else {
            throw error;
        }
    } finally {
        await disconnectDatabase();
    }
};

main().catch((error: unknown) => {
    console.error("Échec de l'amorçage :", error instanceof Error ? error.message : error);
    process.exit(1);
});
