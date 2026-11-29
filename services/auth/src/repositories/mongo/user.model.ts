import mongoose, { Schema, type InferSchemaType } from "mongoose";
import { ROLES } from "@cms-intelligent/shared";

const userSchema = new Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },

        // Hash bcrypt (jamais le mot de passe en clair), exclu des requêtes par défaut.
        password: {
            type: String,
            required: true,
            select: false,
        },

        role: {
            type: String,
            enum: ROLES,
            default: "user",
            required: true,
        },

        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
    }
);

export type UserDocument = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };

export const UserModel = mongoose.model("User", userSchema);
