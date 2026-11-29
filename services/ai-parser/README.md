# AiParserService

Microservice d'analyse d'un site (notamment généré par **Lovable**) : il reçoit un instantané HTML/DOM, demande à
un LLM d'identifier les **sections** et leurs **champs éditables**, valide strictement la réponse et produit un
**JSON Schema (draft 2020-12)** destiné au futur générateur de formulaires.

> Aucun appel à un LLM réel n'a été effectué pendant le développement. Le fournisseur par défaut est **simulé**
> (`mock`) : il fonctionne hors ligne, sans clé ni coût. Le fournisseur réel est prêt mais **non vérifié**.

## Architecture

```
src/
  config/env.ts                       Configuration validée par Zod (fournisseur LLM, limites)
  domain/                             Contrats Zod (contract.ts), limites, erreurs, validation des URL
  extraction/html-outline.extractor   HTML → arborescence simplifiée (htmlparser2, aucun script exécuté)
  prompt/                             Format de l'arborescence + construction du prompt (délimiteurs à nonce)
  llm/                                Interface LlmProvider, fournisseurs mock / openai-compatible, Factory
  validation/llm-response.parser      Texte du LLM → JSON → LlmAnalysisSchema (Zod strict)
  validation/analysis-resolver        Références → nœuds réels, contrôles de cohérence, ids normalisés, valeurs
  schema/                             Factory de schéma par type de champ + SchemaBuilder (vérifié par Ajv 2020)
  repositories/analysis.repository    Interface AnalysisRepository + implémentation en mémoire
  services/analysis.service           Orchestration (aucune logique HTTP ni réseau)
  http/                               Routes Express, limitation de débit par utilisateur
  container.ts                        Racine de composition (injection des dépendances)
```

Chaque étape a une responsabilité unique et reçoit ses dépendances par constructeur ; le fournisseur LLM est
choisi par `createLlmProvider(env)` (Factory) et injecté dans `AnalysisService` via `container.ts`.

### Parcours d'une requête

1. Navigateur → `POST /api/ai/analyses` (proxy Vite) → **API Gateway** (4000) : Helmet, CORS, limitation globale,
   `X-Request-Id`, relais sans lecture du corps, délai `AI_PARSER_PROXY_TIMEOUT_MS`.
2. **AiParserService** (4002) : corps JSON limité, `requireAuth` (JWT d'accès vérifié localement),
   `requireRole("admin", "editor")`, limitation par utilisateur (`AI_RATE_LIMIT_*`), validation Zod de l'entrée.
3. `AnalysisService.analyze` :
   1. **extraction** de l'arborescence (`<script>`, `<style>`, `<iframe>`, `<template>`, `<noscript>`, attributs
      `on*`/`style` ignorés ; limites d'éléments et de profondeur) — 422 si rien n'est exploitable ;
   2. **prompt** : consignes système + arborescence entre marqueurs contenant un nonce aléatoire ;
   3. **appel LLM** (délai, taille de réponse bornés ; annulé si le client se déconnecte) ;
   4. **validation Zod** stricte de la réponse (clés inconnues refusées) — 502 `AI_RESPONSE_INVALID` sinon ;
   5. **résolution** : chaque référence doit exister, être dans sa section et correspondre au type (un `url`
      sur un `<a href>`, une `image` sur un `<img src>` sûr…) ; les incohérences deviennent des avertissements ;
   6. **JSON Schema** + valeurs par défaut extraites du DOM, validés par **Ajv** (mode strict, draft 2020-12) ;
   7. validation finale du résultat (`ParseResultSchema`), enregistrement, journal **sans contenu** (métadonnées).
4. Réponse `201` avec le résultat, ou erreur JSON `{ error: { code, message } }`.

## API

| Méthode | Chemin (via la gateway) | Rôles | Description |
|---|---|---|---|
| `GET` | `/api/ai/health` | public | Santé du service |
| `GET` | `/api/ai/capabilities` | admin, editor | Formats acceptés, limites, fournisseur, version du prompt |
| `POST` | `/api/ai/analyses` | admin, editor | Corps `{ "html": "…", "siteName"?: "…" }` → `201` + résultat |
| `GET` | `/api/ai/analyses/:id` | admin, editor | Relit une analyse (propriétaire ou admin ; sinon 404) |

Authentification : en-tête `Authorization: Bearer <JWT d'accès>` uniquement (aucun cookie), donc pas de jeton
CSRF requis sur ces routes. Le rôle `user` reçoit 403.

| Code | Cas |
|---|---|
| 400 `VALIDATION_ERROR` | Corps invalide, champ inconnu, identifiant mal formé |
| 401 / 403 | JWT absent ou invalide / rôle insuffisant |
| 413 `PAYLOAD_TOO_LARGE` | Corps JSON trop volumineux |
| 422 `NO_EDITABLE_CONTENT` | Aucun élément exploitable ou aucune section retenue |
| 429 `TOO_MANY_REQUESTS` | Limite d'analyses par utilisateur atteinte |
| 502 `AI_PROVIDER_ERROR` / `AI_RESPONSE_INVALID` | Fournisseur en erreur / réponse non conforme (texte du LLM jamais renvoyé) |
| 504 `AI_TIMEOUT` | Délai du fournisseur dépassé |

## Formats d'entrée pris en charge

- **Pris en charge** : une chaîne **HTML** (instantané du DOM rendu, page HTML statique ou export). Pour un site
  React/Lovable, le DOM rendu s'obtient dans le navigateur (outils de développement → *Copy outerHTML* de
  `<html>`), puis se colle dans la page **Analyse IA** du CMS ou s'envoie à l'API.
- **Non pris en charge** : récupération d'une URL (désactivée : risque SSRF, voir Sécurité), rendu d'une
  application React par le service (pas de navigateur sans tête), analyse des fichiers source `.tsx`.
  Un HTML « vide » (simple `<div id="root">` d'une SPA non rendue) donne une erreur 422.

## Contrat du résultat

Défini et validé par Zod dans [src/domain/contract.ts](src/domain/contract.ts) (`ParseResultSchema`) :

- `analysisId`, `createdAt`, `status` (`complete`, ou `partial` dès qu'il y a un avertissement), `siteName` ;
- `source` : `{ kind: "html", chars, sha256 }` (le HTML lui-même n'est pas conservé dans le résultat) ;
- `promptVersion` (`lovable-sections-v1`), `provider` `{ name, model }` ;
- `sections[]` : `id`, `label`, `kind` (`hero`, `features`, `pricing`, `testimonials`, `faq`, `cta`,
  `navigation`, `footer`, `other`), `nodeRef`, `fingerprint`, `fields[]` ;
- champs : `text` (≤ 300), `longText` (≤ 5 000), `url` (http(s), mailto, tel, ancre ou chemin relatif),
  `image` (`{ src, alt }`), `list` (`itemCount`, `itemFields[]` scalaires) ;
- `jsonSchema` (dialecte `https://json-schema.org/draft/2020-12/schema`) et `defaults` (valeurs actuelles du DOM,
  conformes au schéma) ;
- `warnings[]` : `{ code, message, path? }` — ex. `FIELD_TYPE_MISMATCH`, `FIELD_NODE_NOT_FOUND`,
  `FIELD_OUTSIDE_SECTION`, `SECTION_OVERLAP`, `DUPLICATE_FIELD`, `LIST_ITEM_MISMATCH`, `OUTLINE_TRUNCATED`,
  `ELEMENT_LIMIT_REACHED` ;
- `stats` : éléments, taille de l'arborescence, sections, champs, durée.

Le JSON Schema est strict : `additionalProperties: false` et `required` à chaque niveau, longueurs maximales,
motif d'URL sûr. Les annotations `x-cms-section` et `x-cms-field` indiquent au générateur de formulaires le type
d'éditeur à utiliser (elles n'ont pas d'effet de validation).

### Identifiants et stabilité

- `id` de section et de champ : proposés par le LLM puis **normalisés** en camelCase ASCII
  (`[a-z][a-zA-Z0-9]*`, 48 caractères max) et **dédoublonnés** (`linkLabel`, `linkLabel2`…) ; identifiant de
  repli `sectionN` / `fieldN`. Ils sont uniques dans un résultat, mais **pas garantis stables** d'une analyse à
  l'autre (un LLM peut nommer différemment ; le fournisseur simulé, lui, est déterministe).
- `nodeRef` (`n1`, `n2`…) : numérotation de l'arborescence d'une analyse donnée ; change si le DOM change.
- `fingerprint` : 16 caractères hexadécimaux du SHA-256 du **chemin structurel** de la section (balises et rangs,
  sans les classes Tailwind ni le texte). Stable tant que la structure du DOM ne change pas : c'est la meilleure
  clé pour rapprocher deux analyses (mois 3).

## Exemple (données fictives)

Entrée (extrait de [test/fixtures/lovable-landing.html](test/fixtures/lovable-landing.html)) :

```html
<section id="hero" class="container mx-auto grid gap-10 px-4 py-24 md:grid-cols-2">
  <h1 class="text-4xl font-extrabold">Créez des sites qui <span class="text-primary">convertissent</span></h1>
  <p class="text-lg text-muted-foreground">Une plateforme fictive pour lancer votre activité…</p>
  <a href="/inscription" class="…">Commencer gratuitement</a> <a href="#tarifs" class="…">Voir les tarifs</a>
  <img src="https://images.example.com/hero-fictif.webp" alt="Aperçu du tableau de bord fictif" />
</section>
```

Résultat (fournisseur simulé, extrait) : 6 sections (`navigation`, `hero`, `fonctionnalites`, `tarifs`, `avis`,
`footer`), 19 champs, statut `complete`.

```json
{
  "id": "hero", "label": "Bannière principale", "kind": "hero", "nodeRef": "n13", "fingerprint": "a92bc53dbabfbd5f",
  "fields": [
    { "id": "title", "label": "Titre", "type": "text", "nodeRef": "n15" },
    { "id": "description", "label": "Texte", "type": "longText", "nodeRef": "n17" },
    { "id": "linkLabel", "label": "Texte du lien", "type": "text", "nodeRef": "n19" },
    { "id": "linkUrl", "label": "Lien", "type": "url", "nodeRef": "n19" },
    { "id": "image", "label": "Image", "type": "image", "nodeRef": "n21" }
  ]
}
```

JSON Schema correspondant (extrait de `jsonSchema.properties.hero`, motif d'URL abrégé) :

```json
{
  "type": "object", "title": "Bannière principale", "x-cms-section": "hero",
  "properties": {
    "title": { "type": "string", "minLength": 1, "maxLength": 300, "title": "Titre", "x-cms-field": "text" },
    "description": { "type": "string", "maxLength": 5000, "title": "Texte", "x-cms-field": "longText" },
    "linkUrl": { "type": "string", "minLength": 1, "maxLength": 2048, "pattern": "^(?:…)$", "x-cms-field": "url" },
    "image": {
      "type": "object", "x-cms-field": "image",
      "properties": { "src": { "type": "string", "pattern": "^(?:…)$" }, "alt": { "type": "string", "maxLength": 300 } },
      "required": ["src", "alt"], "additionalProperties": false
    }
  },
  "required": ["title", "description", "linkLabel", "linkUrl", "linkLabel2", "linkUrl2", "image"],
  "additionalProperties": false
}
```

Valeurs par défaut : `defaults.hero.title = "Créez des sites qui convertissent"`,
`defaults.hero.image = { "src": "https://images.example.com/hero-fictif.webp", "alt": "Aperçu du tableau de bord fictif" }`.

## Utilisation sous Windows

```powershell
# Démonstration hors ligne (fournisseur simulé), sans démarrer de service ni de base :
pnpm --filter @cms-intelligent/ai-parser-service run demo:parse
pnpm --filter @cms-intelligent/ai-parser-service run demo:parse -- test\fixtures\prompt-injection.html

# Tests, typage, lint du service :
pnpm --filter @cms-intelligent/ai-parser-service exec vitest run
pnpm --filter @cms-intelligent/ai-parser-service run typecheck
pnpm --filter @cms-intelligent/ai-parser-service run lint
```

Dans l'application (`pnpm db:dev` puis `pnpm dev`, voir le README racine) : se connecter avec un compte
`admin` ou `editor`, ouvrir **Analyse IA** dans le menu de droite, coller du HTML ou importer un fichier `.html`
(par exemple `test/fixtures/lovable-landing.html`), puis **Analyser**.

## Configuration

| Variable | Défaut | Rôle |
|---|---|---|
| `LLM_PROVIDER` | `mock` | `mock` (simulé) ou `openai-compatible` |
| `LLM_BASE_URL` | — | URL de base de l'API (`https://…`, `http` accepté seulement pour `localhost`) |
| `LLM_API_KEY` | — | Clé du fournisseur (uniquement dans `.env`, jamais commitée ni journalisée) |
| `LLM_MODEL` | — | Nom du modèle |
| `LLM_TIMEOUT_MS` | 45000 | Délai maximal d'un appel |
| `LLM_MAX_OUTPUT_TOKENS` | 4096 | Taille maximale de la réponse demandée |
| `AI_MAX_HTML_CHARS` | 500000 | Taille maximale du HTML |
| `AI_RATE_LIMIT_WINDOW_MINUTES`, `AI_RATE_LIMIT_MAX` | 15, 10 | Analyses par utilisateur et par fenêtre |

Côté gateway : `AI_PARSER_PROXY_TIMEOUT_MS` (60000) doit rester supérieur à `LLM_TIMEOUT_MS`.

### Fournisseur simulé

`LLM_PROVIDER=mock` (valeur par défaut). Il applique une heuristique déterministe sur l'arborescence (balises
`section`/`header`/`footer`/`nav`, titres, paragraphes, liens, images, éléments répétés) et renvoie une réponse au
**même format** qu'un LLM, qui passe par toute la chaîne de validation. Il prouve le parcours, pas la qualité ni
le fonctionnement d'un vrai LLM.

### Fournisseur réel (procédure prévue, non testée)

1. Choisir un fournisseur exposant une API compatible OpenAI `POST {LLM_BASE_URL}/chat/completions` avec
   `response_format: { type: "json_object" }` ; vérifier les conditions d'utilisation des données envoyées
   (le HTML analysé est transmis au fournisseur).
2. Dans `services/ai-parser/.env` uniquement : `LLM_PROVIDER=openai-compatible`, `LLM_BASE_URL`, `LLM_MODEL`,
   `LLM_API_KEY`. Le service refuse de démarrer si l'une manque.
3. Redémarrer le service ; `GET /api/ai/capabilities` doit indiquer `openai-compatible`.
4. Tester d'abord avec les fixtures fictives. Les erreurs du fournisseur sont converties en 502/504 sans
   renvoyer ni journaliser la clé ou le texte de la réponse.

## Sécurité

- Le HTML, le DOM et la réponse du LLM sont des **données non fiables**. Le HTML est seulement analysé
  (htmlparser2), jamais exécuté ni rendu ; les éléments actifs sont ignorés.
- Prompt : consignes système séparées, données entre marqueurs à **nonce aléatoire** (un faux marqueur dans la
  page ne peut pas « fermer » le bloc), consigne explicite d'ignorer les instructions contenues dans la page.
  **Un prompt n'est pas une garantie** : la vraie protection est la validation en aval (Zod strict, références
  vérifiées contre le DOM réel, types contrôlés, valeurs extraites du DOM et non du LLM, schéma vérifié par Ajv).
  Le test d'injection (`test/fixtures/prompt-injection.html`) vérifie que ces garde-fous tiennent avec le
  fournisseur simulé et des réponses IA hostiles scriptées ; il ne prouve pas la résistance d'un vrai LLM.
- URL : seules `http(s)`, `mailto`, `tel`, ancres et chemins relatifs sont acceptées ; `javascript:`, `data:`,
  `vbscript:`… sont rejetées (avertissement `FIELD_TYPE_MISMATCH`).
- **SSRF** : aucune URL n'est récupérée par le service ; la seule sortie réseau est l'appel au fournisseur LLM
  configuré par l'administrateur (redirections refusées, taille et délai bornés).
- Journaux : métadonnées uniquement (taille, empreinte, nombre de sections, durée) ; jamais le HTML, le prompt
  ni la réponse du LLM.
- Limites : taille du corps, nombre d'éléments, profondeur, taille de l'arborescence envoyée, taille de la
  réponse, délai, nombre de sections/champs/éléments de liste, débit par utilisateur.
- La validation Zod/JSON Schema **ne remplace pas** la sanitisation des contenus riches et leur affichage
  sécurisé (à traiter dans le ContentService et le front). La page Analyse IA affiche tout en texte seul.

## Persistance

Les résultats sont enregistrés via l'interface `AnalysisRepository` dans une implémentation **en mémoire**
(100 analyses maximum, perdues au redémarrage, une seule instance). **MongoDB n'est pas branché** pour ce
service : une implémentation `MongoAnalysisRepository` pourra être ajoutée sans modifier `AnalysisService`
(index sur `ownerId`/`createdAt`, taille de document à surveiller pour les gros schémas). Les tests en mémoire
vérifient le contrat du dépôt et le contrôle d'accès, pas le comportement d'une vraie base.

## Limites connues

- Entrée HTML uniquement ; pas de rendu de SPA, pas d'URL, pas de fichiers source.
- Arborescence tronquée à 60 000 caractères pour le LLM (avertissement `OUTLINE_TRUNCATED`) : sur une très grosse
  page, les sections de fin peuvent manquer.
- Listes : la structure du premier élément est appliquée aux autres ; un élément différent est ignoré
  (`LIST_ITEM_MISMATCH`), par exemple un texte de plus de 300 caractères quand le premier élément est de type `text`.
- Le fournisseur simulé est une heuristique : libellés génériques, certains champs mal typés (ex. un prix détecté
  comme paragraphe).
- Identifiants non stables entre deux analyses (voir plus haut).
- Fournisseur réel jamais testé avec un vrai service.

## Transmis au générateur de formulaires (mois 3)

`jsonSchema` (structure, types, contraintes, annotations `x-cms-*`), `defaults` (contenu initial valide),
`sections[]` (ordre, libellés, `kind`, `fingerprint` pour rapprocher des analyses successives) et `warnings[]`
(points à faire vérifier par l'éditeur).
