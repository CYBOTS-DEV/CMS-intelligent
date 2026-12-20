import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ArrowLeft } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@cms-intelligent/ui";
import type { Content, ContentSite, ContentSnapshot } from "../../model/content.model";
import { isJsonObject } from "../../model/dynamic-content-schema";
import { useContentEditorPresenter, type ContentDraft } from "../../presenters/use-content-editor-presenter";
import { DynamicContentForm } from "../components/dynamic-content-form";

function isContentDraft(value: unknown): value is ContentDraft {
    if (!isJsonObject(value)) return false;
    return (
        typeof value.title === "string" &&
        isJsonObject(value.jsonSchema) &&
        isJsonObject(value.data) &&
        (value.siteName === undefined || typeof value.siteName === "string")
    );
}

function ContentEditorForm({
    content,
    snapshot,
    sites,
    sitesLoading,
    saving,
    publishing,
    onSave,
    onCreated,
    onPublish,
    onUnpublish,
    onUploadImage,
}: {
    content: Content | null;
    snapshot: ContentSnapshot;
    sites: ContentSite[];
    sitesLoading: boolean;
    saving: boolean;
    publishing: boolean;
    onSave(snapshot: ContentSnapshot): Promise<Content | null>;
    onCreated(content: Content): void;
    onPublish(): void;
    onUnpublish(): void;
    onUploadImage(siteId: string, file: File): Promise<string>;
}) {
    const [title, setTitle] = useState(snapshot.title);
    const [siteName, setSiteName] = useState(snapshot.siteName ?? "");
    const [siteId, setSiteId] = useState(snapshot.siteId ?? "");
    const [contentType, setContentType] = useState(snapshot.contentType ?? "page");
    const [showMetadataErrors, setShowMetadataErrors] = useState(false);
    const normalizedTitle = title.trim();
    const normalizedSiteName = siteName.trim();
    const normalizedContentType = contentType.trim();
    const contentTypeError = !/^[a-z][a-z0-9-]{0,63}$/.test(normalizedContentType)
        ? "Le type doit être un identifiant simple en minuscules."
        : null;
    const titleError =
        normalizedTitle.length < 2 || normalizedTitle.length > 120 || /[<>]/.test(normalizedTitle)
            ? "Le titre doit contenir entre 2 et 120 caractères et ne pas contenir de balise."
            : null;
    const siteNameError =
        normalizedSiteName.length > 120 || /[<>]/.test(normalizedSiteName)
            ? "Le nom du site ne peut pas dépasser 120 caractères ni contenir de balise."
            : null;

    const save = async (data: Record<string, unknown>) => {
        setShowMetadataErrors(true);
        if (titleError || siteNameError || contentTypeError) return;
        const saved = await onSave({
            title: normalizedTitle,
            ...(normalizedSiteName ? { siteName: normalizedSiteName } : {}),
            ...(siteId ? { siteId } : {}),
            contentType: normalizedContentType,
            jsonSchema: snapshot.jsonSchema,
            data,
        });
        if (saved && !content) onCreated(saved);
    };

    return (
        <DynamicContentForm
            key={`${content?.id ?? "new"}-${content?.version ?? 0}`}
            jsonSchema={snapshot.jsonSchema}
            initialData={snapshot.data}
            saving={saving || publishing}
            submitLabel={content ? "Enregistrer les modifications" : "Créer le contenu"}
            onSubmit={save}
            onUploadImage={siteId ? (file) => onUploadImage(siteId, file) : undefined}
        >
            <Card>
                <CardHeader>
                    <CardTitle>Informations du contenu</CardTitle>
                    <CardDescription>Les valeurs sont conservées comme données texte et validées selon leur JSON Schema.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <Label htmlFor="content-type">Type de contenu</Label>
                        <Input
                            id="content-type"
                            value={contentType}
                            maxLength={64}
                            pattern="[a-z][a-z0-9-]*"
                            required
                            aria-invalid={showMetadataErrors && contentTypeError ? true : undefined}
                            onChange={(event) => setContentType(event.currentTarget.value)}
                        />
                        {showMetadataErrors && contentTypeError && (
                            <p className="text-sm text-destructive" role="alert">{contentTypeError}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="content-site">Site consommateur</Label>
                        <select
                            id="content-site"
                            value={siteId}
                            disabled={sitesLoading}
                            onChange={(event) => setSiteId(event.currentTarget.value)}
                            className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
                        >
                            <option value="">Aucun site — contenu privé</option>
                            {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                        </select>
                        {!sitesLoading && sites.length === 0 && (
                            <p className="text-sm text-muted-foreground">Aucun site actif. Un administrateur doit d’abord créer un site consommateur.</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="content-title">Titre du contenu</Label>
                        <Input
                            id="content-title"
                            value={title}
                            minLength={2}
                            maxLength={120}
                            required
                            aria-required="true"
                            aria-invalid={showMetadataErrors && titleError ? true : undefined}
                            aria-describedby={showMetadataErrors && titleError ? "content-title-error" : undefined}
                            onBlur={() => setShowMetadataErrors(true)}
                            onChange={(event) => setTitle(event.currentTarget.value)}
                        />
                        {showMetadataErrors && titleError && (
                            <p id="content-title-error" className="text-sm text-destructive" role="alert">{titleError}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="content-site-name">Nom du site (facultatif)</Label>
                        <Input
                            id="content-site-name"
                            value={siteName}
                            maxLength={120}
                            aria-invalid={showMetadataErrors && siteNameError ? true : undefined}
                            aria-describedby={showMetadataErrors && siteNameError ? "content-site-error" : undefined}
                            onBlur={() => setShowMetadataErrors(true)}
                            onChange={(event) => setSiteName(event.currentTarget.value)}
                        />
                        {showMetadataErrors && siteNameError && (
                            <p id="content-site-error" className="text-sm text-destructive" role="alert">{siteNameError}</p>
                        )}
                    </div>
                    {content && (
                        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                            <span className="text-sm text-muted-foreground">
                                Statut : {content.status === "published" ? "publié" : "brouillon"}
                                {content.publishedSnapshot && content.publishedSnapshot.version !== content.version
                                    ? ` · version ${content.publishedSnapshot.version} toujours servie publiquement`
                                    : ""}
                            </span>
                            <Button
                                type="button"
                                disabled={saving || publishing || !siteId}
                                onClick={onPublish}
                            >
                                {publishing ? "Publication…" : "Publier la version enregistrée"}
                            </Button>
                            {content.publishedSnapshot && (
                                <Button type="button" variant="outline" disabled={saving || publishing} onClick={onUnpublish}>
                                    Dépublier
                                </Button>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>
        </DynamicContentForm>
    );
}

export function ContentEditorPage() {
    const { id } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const draft = isContentDraft(location.state) ? location.state : null;
    const presenter = useContentEditorPresenter(id, draft);

    if (presenter.state.status === "loading") return <p role="status">Chargement du contenu…</p>;
    if (presenter.state.status === "error") {
        return (
            <div className="space-y-4">
                <p className="text-sm text-destructive" role="alert">{presenter.state.message}</p>
                <Button asChild variant="outline"><Link to={id ? "/contenus" : "/analyse-ia"}>Retour</Link></Button>
            </div>
        );
    }

    const { content, snapshot } = presenter.state;
    const rootTitle = typeof snapshot.jsonSchema.title === "string" ? snapshot.jsonSchema.title : snapshot.title;

    return (
        <div className="space-y-6">
            <Button asChild variant="ghost" size="sm">
                <Link to="/contenus"><ArrowLeft aria-hidden="true" />Retour aux contenus</Link>
            </Button>
            <header className="space-y-1">
                <h1 className="text-2xl font-bold">{content ? "Modifier le contenu" : "Créer un contenu"}</h1>
                <p className="text-sm text-muted-foreground">
                    {rootTitle}{content ? ` · version ${content.version}` : ""}
                </p>
            </header>
            <ContentEditorForm
                key={`${content?.id ?? "new"}-${content?.version ?? 0}`}
                content={content}
                snapshot={snapshot}
                sites={presenter.sites}
                sitesLoading={presenter.sitesLoading}
                saving={presenter.saving}
                publishing={presenter.publishing}
                onSave={presenter.save}
                onCreated={(created) => navigate(`/contenus/${encodeURIComponent(created.id)}`, { replace: true })}
                onPublish={() => void presenter.publish()}
                onUnpublish={() => void presenter.unpublish()}
                onUploadImage={presenter.uploadMedia}
            />
        </div>
    );
}
