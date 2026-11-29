import type { Role } from "./types";

export type NavIcon = "dashboard" | "content" | "ai" | "media" | "audit" | "users";

export interface NavItem {
    to: string;
    label: string;
    icon: NavIcon;
    /** `false` = fonctionnalité prévue pour un mois suivant du cahier des charges. */
    available: boolean;
    /** Rôles autorisés ; absent = tous les rôles. */
    roles?: Role[];
    plannedFor?: string;
    description: string;
}

/** Menu principal (affiché à droite pour tous les rôles). */
export const NAV_ITEMS: NavItem[] = [
    { to: "/", label: "Tableau de bord", icon: "dashboard", available: true, description: "Vue d'ensemble de la plateforme." },
    {
        to: "/contenus",
        label: "Contenus",
        icon: "content",
        available: false,
        plannedFor: "Mois suivants",
        description: "Formulaires générés à partir du JSON Schema, CRUD et versioning des contenus.",
    },
    {
        to: "/analyse-ia",
        label: "Analyse IA",
        icon: "ai",
        available: false,
        roles: ["admin", "editor"],
        plannedFor: "Mois suivants",
        description: "Analyse du code source ou du DOM d'un site Lovable et détection des champs éditables par un LLM.",
    },
    {
        to: "/medias",
        label: "Médias",
        icon: "media",
        available: false,
        plannedFor: "Mois suivants",
        description: "Bibliothèque et gestion des médias.",
    },
    {
        to: "/audit",
        label: "Journal d'audit",
        icon: "audit",
        available: false,
        roles: ["admin"],
        plannedFor: "Mois suivants",
        description: "Historique des modifications effectuées dans le CMS.",
    },
    {
        to: "/utilisateurs",
        label: "Utilisateurs",
        icon: "users",
        available: false,
        roles: ["admin"],
        plannedFor: "Mois suivants",
        description: "Interface de gestion des comptes (l'API d'administration existe déjà dans l'AuthService).",
    },
];

export const navItemsFor = (role: Role): NavItem[] => NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));