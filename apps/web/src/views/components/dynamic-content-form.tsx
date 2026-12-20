import { useId, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Button, Input, Label } from "@cms-intelligent/ui";
import {
    assertSupportedField,
    collectFieldErrors,
    createContentValidator,
    initializeContentData,
    isJsonObject,
    pointerForPath,
    sectionEntries,
    type DataPath,
    type FieldErrors,
    type JsonObject,
} from "../../model/dynamic-content-schema";

interface DynamicContentFormProps {
    jsonSchema: JsonObject;
    initialData: JsonObject;
    saving?: boolean;
    submitLabel: string;
    onSubmit(data: JsonObject): void | Promise<void>;
    onUploadImage?(file: File): Promise<string>;
    children?: ReactNode;
}

function propertySchemas(schema: JsonObject): Record<string, JsonObject> {
    if (!isJsonObject(schema.properties)) throw new Error("Les propriétés du champ sont invalides.");
    const properties: Record<string, JsonObject> = {};
    for (const [id, property] of Object.entries(schema.properties)) {
        if (!isJsonObject(property)) throw new Error(`Le champ « ${id} » est invalide.`);
        properties[id] = property;
    }
    return properties;
}

function requiredProperties(schema: JsonObject): Set<string> {
    return new Set(Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === "string") : []);
}

function updateAtPath(source: JsonObject, path: DataPath, value: unknown, remove = false): JsonObject {
    const next = structuredClone(source);
    let current: Record<string | number, unknown> = next;
    for (let index = 0; index < path.length - 1; index++) {
        const part = path[index]!;
        const nextPart = path[index + 1]!;
        const child = current[part];
        if (typeof child !== "object" || child === null) current[part] = typeof nextPart === "number" ? [] : {};
        current = current[part] as Record<string | number, unknown>;
    }
    const last = path.at(-1);
    if (last === undefined) return source;
    if (remove) {
        if (Array.isArray(current) && typeof last === "number") current.splice(last, 1);
        else delete current[last];
    } else {
        current[last] = value;
    }
    return next;
}

function errorsFor(errors: FieldErrors, path: DataPath): string[] {
    return errors[pointerForPath(path)] ?? [];
}

function FieldControl({
    label,
    path,
    schema,
    value,
    required,
    errors,
    onChange,
    children,
}: {
    label: string;
    path: DataPath;
    schema: JsonObject;
    value: unknown;
    required: boolean;
    errors: FieldErrors;
    onChange(value: unknown, remove?: boolean): void;
    children?: ReactNode;
}) {
    const id = useId();
    const fieldErrors = errorsFor(errors, path);
    const fieldType = assertSupportedField(schema);
    const stringValue = typeof value === "string" ? value : "";
    const controlProps = {
        id,
        value: stringValue,
        required,
        "aria-required": required || undefined,
        "aria-invalid": fieldErrors.length > 0 || undefined,
        "aria-describedby": fieldErrors.length > 0 ? `${id}-errors` : undefined,
        maxLength: typeof schema.maxLength === "number" ? schema.maxLength : undefined,
        onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            const nextValue = event.currentTarget.value;
            onChange(!required && nextValue === "" ? undefined : nextValue, !required && nextValue === "");
        },
    };

    return (
        <div className="space-y-2">
            <Label htmlFor={id}>
                {label}
                {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
            </Label>
            {fieldType === "longText" ? (
                <textarea
                    {...controlProps}
                    rows={4}
                    className="w-full rounded-lg border border-input bg-card p-3 text-sm outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-destructive"
                />
            ) : (
                <Input
                    {...controlProps}
                    type="text"
                    inputMode={fieldType === "url" ? "url" : undefined}
                    autoComplete={fieldType === "url" ? "url" : undefined}
                />
            )}
            {fieldErrors.length > 0 && (
                <ul id={`${id}-errors`} className="space-y-1 text-sm text-destructive" role="alert">
                    {fieldErrors.map((message, index) => (
                        <li key={`${message}-${index}`}>{message}</li>
                    ))}
                </ul>
            )}
            {children}
        </div>
    );
}

function Field({
    name,
    schema,
    path,
    value,
    required,
    errors,
    update,
    onUploadImage,
}: {
    name: string;
    schema: JsonObject;
    path: DataPath;
    value: unknown;
    required: boolean;
    errors: FieldErrors;
    update(path: DataPath, value: unknown, remove?: boolean): void;
    onUploadImage?: (file: File) => Promise<string>;
}) {
    const fieldType = assertSupportedField(schema);
    const label = typeof schema.title === "string" ? schema.title : name;
    const uploadInputId = useId();
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);

    if (fieldType === "image") {
        const properties = propertySchemas(schema);
        const source = properties.src;
        const alt = properties.alt;
        if (!source || !alt) throw new Error(`Le champ image « ${label} » doit définir src et alt.`);
        const imageValue = isJsonObject(value) ? value : {};
        const childRequired = requiredProperties(schema);
        const uploadImage = async (event: ChangeEvent<HTMLInputElement>) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            if (!onUploadImage) {
                setUploadError("Sélectionnez un site avant de téléverser une image.");
                return;
            }
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
                setUploadError("Choisissez une image PNG, JPEG ou WebP de 5 Mio maximum.");
                return;
            }
            setUploading(true);
            setUploadError(null);
            try {
                update([...path, "src"], await onUploadImage(file));
            } catch (error) {
                setUploadError(error instanceof Error ? error.message : "Le téléversement a échoué.");
            } finally {
                setUploading(false);
            }
        };
        return (
            <fieldset className="space-y-4 rounded-lg border border-border p-4">
                <legend className="px-1 text-sm font-semibold">
                    {label}
                    {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
                </legend>
                <FieldControl
                    label={`${label} — URL`}
                    path={[...path, "src"]}
                    schema={{ ...source, "x-cms-field": "url" }}
                    value={imageValue.src}
                    required={childRequired.has("src")}
                    errors={errors}
                    onChange={(next, remove) => update([...path, "src"], next, remove)}
                />
                <div className="space-y-2">
                    <Label htmlFor={uploadInputId}>Téléverser une image</Label>
                    <Input
                        id={uploadInputId}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploading || !onUploadImage}
                        onChange={(event) => void uploadImage(event)}
                    />
                    {uploading && <p role="status" className="text-sm text-muted-foreground">Téléversement…</p>}
                    {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}
                </div>
                <FieldControl
                    label={`${label} — texte alternatif`}
                    path={[...path, "alt"]}
                    schema={{ ...alt, "x-cms-field": "text" }}
                    value={imageValue.alt}
                    required={childRequired.has("alt")}
                    errors={errors}
                    onChange={(next, remove) => update([...path, "alt"], next, remove)}
                />
                {!required && isJsonObject(value) && (
                    <Button type="button" variant="outline" size="sm" onClick={() => update(path, undefined, true)}>
                        Effacer l’image
                    </Button>
                )}
            </fieldset>
        );
    }

    if (fieldType === "list") {
        const itemSchema = schema.items;
        if (!isJsonObject(itemSchema) || itemSchema.type !== "object") throw new Error(`La liste « ${label} » est invalide.`);
        const itemProperties = propertySchemas(itemSchema);
        const itemRequired = requiredProperties(itemSchema);
        const values = Array.isArray(value) ? value : [];
        const minItems = typeof schema.minItems === "number" ? schema.minItems : 0;
        const maxItems = typeof schema.maxItems === "number" ? schema.maxItems : Number.MAX_SAFE_INTEGER;
        const fieldErrors = errorsFor(errors, path);
        return (
            <fieldset className="space-y-4 rounded-lg border border-border p-4">
                <legend className="px-1 text-sm font-semibold">
                    {label}
                    {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
                </legend>
                {values.map((item, index) => (
                    <fieldset key={`${pointerForPath(path)}-${index}`} className="space-y-4 rounded-lg bg-muted/40 p-4">
                        <legend className="px-1 text-xs font-semibold">Élément {index + 1}</legend>
                        {Object.entries(itemProperties).map(([itemName, itemFieldSchema]) => (
                            <Field
                                key={itemName}
                                name={itemName}
                                schema={itemFieldSchema}
                                path={[...path, index, itemName]}
                                value={isJsonObject(item) ? item[itemName] : undefined}
                                required={itemRequired.has(itemName)}
                                errors={errors}
                                update={update}
                                onUploadImage={onUploadImage}
                            />
                        ))}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={values.length <= minItems}
                            onClick={() => update([...path, index], undefined, true)}
                        >
                            Supprimer l’élément {index + 1}
                        </Button>
                    </fieldset>
                ))}
                {fieldErrors.map((message, index) => (
                    <p key={`${message}-${index}`} className="text-sm text-destructive" role="alert">
                        {message}
                    </p>
                ))}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={values.length >= maxItems}
                    onClick={() => update(path, [...values, initializeContentData(itemSchema, {})])}
                >
                    Ajouter un élément à {label}
                </Button>
                {!required && values.length > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => update(path, undefined, true)}>
                        Effacer la liste
                    </Button>
                )}
            </fieldset>
        );
    }

    return (
        <FieldControl
            label={label}
            path={path}
            schema={schema}
            value={value}
            required={required}
            errors={errors}
            onChange={(next, remove) => update(path, next, remove)}
        />
    );
}

export function DynamicContentForm({
    jsonSchema,
    initialData,
    saving = false,
    submitLabel,
    onSubmit,
    onUploadImage,
    children,
}: DynamicContentFormProps) {
    const [data, setData] = useState(() => initializeContentData(jsonSchema, initialData));
    const [submitted, setSubmitted] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const compiled = useMemo(() => {
        try {
            return { validator: createContentValidator(jsonSchema), error: null };
        } catch (error) {
            return { validator: null, error: error instanceof Error ? error.message : "Schéma de contenu invalide." };
        }
    }, [jsonSchema]);
    const sections = useMemo(() => {
        try {
            return { values: sectionEntries(jsonSchema), error: null };
        } catch (error) {
            return { values: [], error: error instanceof Error ? error.message : "Schéma de contenu invalide." };
        }
    }, [jsonSchema]);
    const errors = useMemo(() => {
        if (!submitted || !compiled.validator || compiled.validator(data)) return {};
        return collectFieldErrors(compiled.validator.errors);
    }, [compiled, data, submitted]);

    const update = (path: DataPath, value: unknown, remove = false) => {
        setData((current) => updateAtPath(current, path, value, remove));
        setFormError(null);
    };

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitted(true);
        if (!compiled.validator) {
            setFormError(compiled.error);
            return;
        }
        if (!compiled.validator(data)) return;
        setFormError(null);
        await onSubmit(data);
    };

    if (compiled.error || sections.error) {
        return <p className="text-sm text-destructive" role="alert">{compiled.error ?? sections.error}</p>;
    }

    return (
        <form className="space-y-6" noValidate onSubmit={(event) => void submit(event)}>
            {children}
            {sections.values.map(([sectionId, section]) => {
                const properties = propertySchemas(section);
                const required = requiredProperties(section);
                const sectionLabel = typeof section.title === "string" ? section.title : sectionId;
                const kind = typeof section["x-cms-section"] === "string" ? section["x-cms-section"] : undefined;
                return (
                    <section key={sectionId} className="space-y-5 rounded-xl border border-border bg-card p-5">
                        <header>
                            <h2 className="text-lg font-semibold">{sectionLabel}</h2>
                            {kind && <p className="text-sm text-muted-foreground">{kind}</p>}
                        </header>
                        {Object.entries(properties).map(([name, schema]) => (
                            <Field
                                key={name}
                                name={name}
                                schema={schema}
                                path={[sectionId, name]}
                                value={isJsonObject(data[sectionId]) ? data[sectionId][name] : undefined}
                                required={required.has(name)}
                                errors={errors}
                                update={update}
                                onUploadImage={onUploadImage}
                            />
                        ))}
                    </section>
                );
            })}
            {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
            {submitted && Object.keys(errors).length > 0 && (
                <p className="text-sm text-destructive" role="alert">Corrigez les champs signalés avant d’enregistrer.</p>
            )}
            <Button type="submit" disabled={saving || !compiled.validator}>
                {saving ? "Enregistrement…" : submitLabel}
            </Button>
        </form>
    );
}
