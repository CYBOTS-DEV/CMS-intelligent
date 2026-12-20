import { Schema, model } from "mongoose";

const adminBootstrapSchema = new Schema(
    { _id: { type: String, required: true } },
    { versionKey: false, collection: "admin_bootstrap_claims" },
);

export const AdminBootstrapModel = model("AdminBootstrapClaim", adminBootstrapSchema);
