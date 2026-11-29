import { z } from "zod";
import { ROLES } from "@cms-intelligent/shared";

// bcrypt ne prend en compte que les 72 premiers octets : on borne la longueur.
const passwordSchema = z
    .string()
    .min(12, "Le mot de passe doit contenir au moins 12 caractères")
    .max(72, "Le mot de passe ne doit pas dépasser 72 caractères")
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Le mot de passe est trop long");

const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email("Adresse e-mail invalide"));

const nameSchema = z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères")
    .max(100, "Le nom ne doit pas dépasser 100 caractères")
    .regex(/^[^<>]*$/, "Le nom contient des caractères non autorisés");

/** Inscription publique : aucun champ « role » accepté (strict). */
export const registerSchema = z.strictObject({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
});

export const loginSchema = z.strictObject({
    email: emailSchema,
    password: z.string().min(1, "Le mot de passe est obligatoire").max(256),
});

/** Création d'un compte par un administrateur (rôle explicite). */
export const createUserSchema = registerSchema.extend({
    role: z.enum(ROLES),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
