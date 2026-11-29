import { useState, type FormEvent } from "react";
import { ApiError, errorMessage } from "../model/api-error";
import { useAuth } from "./auth-context";
import { notify } from "./notify";

export interface LoginFieldErrors {
    email?: string;
    password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Presenter de l'écran de connexion : validation locale, appel du modèle, messages. */
export function useLoginPresenter(onSuccess: () => void) {
    const { login } = useAuth();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const validate = (): LoginFieldErrors => {
        const errors: LoginFieldErrors = {};
        if (!EMAIL_PATTERN.test(email.trim())) errors.email = "Saisissez une adresse e-mail valide.";
        if (password.length === 0) errors.password = "Le mot de passe est obligatoire.";
        return errors;
    };

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setFormError(null);
        const errors = validate();
        setFieldErrors(errors);
        if (Object.keys(errors).length > 0) return;

        setSubmitting(true);
        try {
            const user = await login({ email: email.trim(), password });
            notify.success("Connexion réussie", `Bienvenue, ${user.name}.`);
            onSuccess();
        } catch (error) {
            const message =
                error instanceof ApiError && error.status === 429
                    ? "Trop de tentatives. Patientez quelques minutes avant de réessayer."
                    : errorMessage(error);
            setFormError(message);
            setPassword("");
            notify.error("Connexion impossible", error);
        } finally {
            setSubmitting(false);
        }
    };

    return { email, setEmail, password, setPassword, fieldErrors, formError, submitting, submit };
}