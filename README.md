# CMS Intelligent

CMS headless intelligent pour des sites générés (notamment avec **Lovable**) : analyse du site, détection des
contenus éditables par un LLM, JSON Schema, formulaires dynamiques, versioning et API de restitution.

> **État actuel : mois 1 et mois 2.** Authentification, API Gateway, coquille de l'interface (variante B
> « tableau de bord moderne », menu à droite), toasts, et **AiParserService** : analyse d'un instantané HTML/DOM,
> détection des sections et champs éditables par un LLM (fournisseur simulé par défaut), JSON Schema 2020-12
> validé (Zod + Ajv) — voir [services/ai-parser/README.md](services/ai-parser/README.md). La gestion des
> contenus (formulaires, versioning), des médias et le journal d'audit sont **prévus pour les mois suivants** :
> ContentService n'est qu'un squelette et ces pages sont marquées « à venir » dans l'interface.

---

## 1. Architecture

Monorepo **pnpm** (un seul `pnpm-lock.yaml`).

```
apps/
  web/                 Front-end CMS : React 19, TypeScript, Vite 7, Tailwind 4, Shadcn — pattern MVP
packages/
  shared/              Code serveur commun : erreurs, logger, JWT, CSRF, config (Zod), santé
  ui/                  Composants Shadcn partagés (Button, Card, Input, Label, Badge, Sheet, Toaster)
services/
  gateway/   :4000     API Gateway (processus indépendant, point d'entrée unique /api)
  auth/      :4001     AuthService (MongoDB) — opérationnel
  ai-parser/ :4002     AiParserService — analyse HTML/DOM par LLM, JSON Schema (résultats en mémoire)
  content/   :4003     ContentService — squelette (santé + route protégée de statut)
```

### Communication

```
Navigateur ──► Vite (5173) ──/api──► API Gateway (4000) ──/api/auth────► AuthService (4001) ──► MongoDB
                                                       ├─/api/ai──────► AiParserService (4002) ──► LLM (optionnel)
                                                       └─/api/content─► ContentService (4003)
```

- **HTTP/JSON synchrone** uniquement. Le navigateur ne parle qu'à la gateway (via le proxy Vite en
  développement : appels *same-origin*, donc cookies `SameSite=Strict` utilisables).
- **API Gateway** : Helmet, CORS limité à `ALLOWED_ORIGINS`, limitation de débit globale, identifiant de requête
  (`X-Request-Id`) propagé, `X-Forwarded-*`, relais (http-proxy-middleware), `GET /api/health` qui agrège la
  santé des trois services (503 si l'un est indisponible), réponse JSON 502 si un service est injoignable.
- **AuthService** émet les JWT d'accès ; les autres services les **vérifient localement** avec le même
  `JWT_ACCESS_SECRET` (`issuer`/`audience` contrôlés). Aucun appel inter-services pour authentifier.
- Chaque service est un processus Node/Express autonome avec sa propre configuration validée au démarrage.

### Principes appliqués

- **Back-end** : SOLID, *Repository* (`services/auth/src/repositories/ports.ts`, implémentations Mongo et
  mémoire ; `services/ai-parser/src/repositories/analysis.repository.ts`), *Factory* (fournisseur LLM, schéma
  de champ par type) et **injection de dépendances** par composition explicite (`container.ts`, `createApp(deps)`).
- **Front-end MVP** : `model/` (client HTTP, modèles d'API, types), `presenters/` (hooks d'état et de logique),
  `views/` (composants sans logique métier). Les dépendances sont injectées par contexte
  (`presenters/dependencies.ts`), ce qui permet les tests avec des modèles simulés.

---

## 2. Prérequis sous Windows

| Outil | Version | Remarque |
|---|---|---|
| Node.js | `^22.22.0`, `^24` ou `>=26` (testé avec **26.5.0**) | champ `engines` de `package.json` |
| pnpm | **12.5.1** (`packageManager`) | installation locale possible, voir ci-dessous |
| Git | 2.45+ | |
| MongoDB | aucune installation requise | `pnpm db:dev` lance un MongoDB local (voir § 5) ; une instance externe peut aussi être utilisée |

### pnpm sans installation globale

Corepack n'est pas fourni avec Node 26. Installation locale dans un dossier temporaire (aucune modification système) :

```powershell
npm.cmd install --prefix "$env:TEMP\pnpm-tool" pnpm@12.5.1
$env:PATH = "$env:TEMP\pnpm-tool\node_modules\@pnpm\exe.win32-x64;$env:PATH"   # pour la session courante
pnpm --version
```

> Utilisez `npm.cmd` si l'exécution de `npm.ps1` est bloquée par la stratégie PowerShell.

### Réseau d'entreprise (proxy avec inspection TLS)

Si `npm`/`pnpm` échouent avec `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` / `SELF_SIGNED_CERT_IN_CHAIN`, c'est souvent
qu'un `cafile` configuré dans le `.npmrc` utilisateur **remplace** les autorités racines par défaut. Sans rien
modifier de global, construisez un fichier combiné (autorités de l'entreprise + autorités racines de Node) et
utilisez-le **pour la session uniquement** :

```powershell
$env:npm_config_cafile   = "$env:TEMP\cms-ca-bundle.pem"   # pnpm / npm
$env:NODE_EXTRA_CA_CERTS = "$env:TEMP\cms-ca-bundle.pem"   # téléchargements faits par Node (ex. binaire mongod des tests)
```

---

## 3. Installation

```powershell
cd C:\thamer\CMS-intelligent
pnpm install --frozen-lockfile     # installation reproductible ; postinstall compile packages/shared
```

Notes :
- `pnpm-workspace.yaml` force **Vite 7** (`overrides`) et liste les paquets autorisés à exécuter un script
  d'installation (`allowBuilds`). `minimumReleaseAgeExclude` contient une exception ajoutée par pnpm pour une
  version récente de `lucide-react`.
- Ne pas utiliser `npm install` ni `yarn` dans le dépôt.

---

## 4. Configuration (`.env`)

Chaque service lit un fichier `.env` **dans son propre dossier** (jamais commité, ignoré par Git). Pour le
développement local, une commande crée les fichiers manquants à partir des `.env.example` et remplace
**uniquement** les secrets encore à leur valeur d'exemple (`remplacer-par-…`) par des valeurs aléatoires, sans
les afficher et en gardant `JWT_ACCESS_SECRET` identique dans auth, ai-parser et content :

```powershell
pnpm setup:env
```

Configuration manuelle (alternative) :

```powershell
Copy-Item services\gateway\.env.example   services\gateway\.env
Copy-Item services\auth\.env.example      services\auth\.env
Copy-Item services\ai-parser\.env.example services\ai-parser\.env
Copy-Item services\content\.env.example   services\content\.env
# Générer un secret (à faire deux fois : JWT_ACCESS_SECRET et CSRF_SECRET, différents) :
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

| Variable | Services | Rôle |
|---|---|---|
| `PORT` | tous | Port d'écoute (4000 à 4003) |
| `NODE_ENV` | tous | `development`, `test` ou `production` |
| `LOG_LEVEL` | tous | `debug`, `info`, `warn`, `error` |
| `TRUST_PROXY` | tous | Nombre de proxys de confiance (0 pour la gateway en local, 1 derrière la gateway) |
| `ALLOWED_ORIGINS` | gateway, auth | Origines autorisées (CORS et contrôle de l'en-tête `Origin`), séparées par des virgules |
| `RATE_LIMIT_WINDOW_MINUTES`, `RATE_LIMIT_MAX` | gateway | Limitation de débit globale |
| `AUTH_SERVICE_URL`, `AI_PARSER_SERVICE_URL`, `CONTENT_SERVICE_URL` | gateway | Adresses internes des services |
| `AI_PARSER_PROXY_TIMEOUT_MS` | gateway | Délai de relais vers l'AiParserService (60 000 ms), supérieur à `LLM_TIMEOUT_MS` |
| `LLM_PROVIDER` | ai-parser | `mock` (défaut : simulé, hors ligne, sans clé) ou `openai-compatible` |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | ai-parser | Fournisseur réel uniquement (obligatoires dans ce cas) ; la clé reste dans `.env` |
| `LLM_TIMEOUT_MS`, `LLM_MAX_OUTPUT_TOKENS` | ai-parser | Délai (45 000 ms) et taille maximale de la réponse du LLM |
| `AI_MAX_HTML_CHARS` | ai-parser | Taille maximale du HTML soumis (500 000 caractères) |
| `AI_RATE_LIMIT_WINDOW_MINUTES`, `AI_RATE_LIMIT_MAX` | ai-parser | Analyses autorisées par utilisateur (10 / 15 min) |
| `MONGODB_URI` | auth | URI de la base MongoDB d'AuthService |
| `JWT_ACCESS_SECRET` | auth, ai-parser, content | Secret de signature des JWT (≥ 32 caractères, **identique** dans ces services) |
| `CSRF_SECRET` | auth | Secret du jeton CSRF (≥ 32 caractères, différent du précédent) |
| `JWT_ISSUER`, `JWT_AUDIENCE` | auth, ai-parser, content | Émetteur / audience attendus dans les JWT |
| `ACCESS_TOKEN_TTL_SECONDS` | auth | Durée de vie du JWT d'accès (900 s par défaut, 3 600 max) |
| `REFRESH_TOKEN_TTL_DAYS` | auth | Durée de vie du refresh token (7 j par défaut) |
| `PUBLIC_REGISTRATION` | auth | Inscription publique (rôle `user` uniquement) ; `false` par défaut |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` | auth (`seed:admin`) | Amorçage du premier administrateur ; le mot de passe est normalement saisi de façon masquée |
| `VITE_GATEWAY_URL` | web (`.env.local`) | Cible du proxy `/api` de Vite (`http://127.0.0.1:4000` par défaut) |
| `MONGO_DEV_PORT`, `MONGO_DEV_DBPATH` | `pnpm db:dev` (facultatif) | Port (27017) et dossier de données (`.data/mongo`) du MongoDB de développement |

Aucun secret n'a de valeur par défaut : un service refuse de démarrer si un secret manque ou est trop court.

---

## 5. Lancer le projet

### Base de données locale, sans Docker

`pnpm db:dev` démarre un vrai serveur MongoDB (binaire `mongod` téléchargé une fois par mongodb-memory-server
dans `%USERPROFILE%\.cache\mongodb-binaries`, ~80 Mo, sans installation système ni droits administrateur) :
- écoute uniquement sur `127.0.0.1:27017`, **sans authentification** : réservé au poste de développement ;
- données **persistantes** dans `.data/mongo` (ignoré par Git) : les comptes survivent aux redémarrages ;
- pour repartir de zéro : arrêter la base puis supprimer le dossier `.data\mongo`.

### Démarrage (deux terminaux)

Terminal 1 — base de données (à laisser ouvert, **Ctrl+C** pour l'arrêter proprement) :

```powershell
pnpm db:dev
```

Terminal 2 — application :

```powershell
pnpm setup:env         # une seule fois : prépare les .env
pnpm seed:admin        # une seule fois : crée le premier administrateur (mot de passe demandé)
pnpm dev               # shared (watch) + gateway + auth + ai-parser + content + web
```

Puis ouvrir <http://localhost:5173> et se connecter avec le compte administrateur.

> Si `pnpm dev` signale `Port 5173 is already in use` (ou 4000 à 4003), une instance précédente tourne encore :
> arrêtez-la (Ctrl+C dans son terminal) avant de relancer. Si le port 27017 reste occupé après la fermeture
> brutale d'un terminal, un `mongod` orphelin tourne encore : arrêtez-le depuis le Gestionnaire des tâches.

Lancement séparé :

```powershell
pnpm dev:services                                        # services uniquement
pnpm dev:web                                             # front uniquement
pnpm --filter @cms-intelligent/gateway run dev           # un service précis
```

Production locale : `pnpm build`, puis `node dist/server.js` dans chaque dossier de service et
`pnpm --filter web exec vite preview` (port 4173, déjà présent dans `ALLOWED_ORIGINS` des exemples).

### Premier administrateur

L'inscription publique ne peut **jamais** attribuer le rôle `admin` (et elle est désactivée par défaut).
Le premier administrateur est créé par `pnpm seed:admin` (lit `ADMIN_EMAIL`/`ADMIN_NAME`, demande le mot de
passe, refuse si un administrateur existe déjà). Les comptes suivants (`editor`, `user`, `admin`) sont créés par
un administrateur via `POST /api/auth/users`.

---

## 6. Vérifications

```powershell
pnpm check            # typecheck + lint + tests + build de tout le monorepo
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Tests MongoDB réels (opt-in, MongoDB éphémère téléchargé une fois, ~800 Mo, aucune installation système) :

```powershell
$env:MONGODB_MEMORY_SERVER = "1"
pnpm --filter @cms-intelligent/auth-service exec vitest run
```

Ce que couvrent les tests :
- **auth** : connexion, erreurs génériques, rotation et détection de réutilisation du refresh token
  (révocation de la famille), déconnexion, CSRF double submit, contrôle d'`Origin`, rôles, inscription
  désactivée, interdiction de s'attribuer un rôle, limitation des tentatives, validation, injection NoSQL ;
  dépôts Mongo contre un vrai `mongod` (opt-in).
- **gateway** : relais, santé agrégée, 502 quand un service est arrêté, CORS, délai de relais propre à chaque service.
- **ai-parser** : validation des entrées, extraction (scripts/iframes ignorés, limites), prompt (délimiteurs à
  nonce, faux marqueurs), fournisseur simulé de bout en bout sur une page fictive multi-sections, JSON Schema validé
  par Ajv (draft 2020-12), rejet des réponses IA malformées/incohérentes, injection de prompt, fournisseur réel
  testé avec un `fetch` simulé (aucun appel réseau), API (401/403/404/413/422/429/502).
- **shared** : 413 `PAYLOAD_TOO_LARGE` distinct des autres erreurs de corps.
- **web** : page Analyse IA (rôles, affichage en texte seul, avertissements, limites, toasts), menu unique à **droite** pour chaque rôle, `main` unique, filtrage des entrées par rôle, tiroir mobile,
  toasts de succès/erreur, connexion (validation, 401, 429), client HTTP (CSRF, refresh, réessai).

---

## 7. Sécurité (mois 1)

- JWT d'accès courts (15 min) conservés **en mémoire** côté navigateur, jamais dans `localStorage`.
- Refresh token opaque dans le cookie `cms_refresh` : `HttpOnly`, `Secure`, `SameSite=Strict`,
  `Path=/api/auth` ; stocké **haché** en base ; rotation à chaque usage ; réutilisation ⇒ révocation de toute la famille.
- CSRF *double submit* : cookie `cms_csrf` (signé HMAC) + en-tête `X-CSRF-Token` exigés pour toute méthode non
  sûre de `/api/auth`, en plus du contrôle de l'en-tête `Origin`.
- Validation Zod de toutes les entrées, corps JSON limités, Helmet, mots de passe bcrypt (12 à 72 caractères).
- Limitation : 5 échecs par IP + e-mail et 30 tentatives par IP sur 15 min pour la connexion ; inscription et
  refresh également limités ; limitation globale à la gateway.

**HTTPS en local** : non nécessaire. Les navigateurs acceptent les cookies `Secure` sur `http://localhost`, et le
proxy Vite rend les appels *same-origin*. Accéder au front par une **adresse IP ou un autre nom d'hôte** que
`localhost` empêcherait les cookies `Secure` : il faudrait alors un certificat local (non configuré).

---

## 8. Limites actuelles

- **MongoDB** : en local, base de développement `pnpm db:dev` (mongod autonome, sans authentification, sans
  réplication ni sauvegarde) ; une base gérée (Docker de l'entreprise ou serveur) reste à prévoir pour les autres
  environnements.
- **Docker** : aucun Dockerfile n'est fourni à ce stade (sera traité avec l'environnement Docker de l'entreprise).
- Limiteurs de débit **en mémoire** : valables pour une seule instance (prévoir Redis en cas de mise à l'échelle).
- La gateway ne vérifie pas elle-même les JWT : chaque service protège ses routes.
- **AiParserService** : entrée HTML uniquement (pas de récupération d'URL, pas d'analyse de fichiers TSX), résultats
  conservés **en mémoire** (perdus au redémarrage, MongoDB non branché), fournisseur LLM réel **jamais testé** avec
  un vrai service. Détails : [services/ai-parser/README.md](services/ai-parser/README.md#limites-connues).
- `apps/web/prototypes/cms-shell.prototype.html` : maquette HTML statique de la variante B retenue (« Tableau de
  bord moderne »), conservée comme référence visuelle ; elle n'est ni importée ni déployée. L'interface réelle de
  cette variante est implémentée dans `apps/web/src`. Ouverture : double-clic sur le fichier.

## 9. Étapes suivantes

1. AiParserService : test avec un fournisseur LLM réel (clé à fournir), persistance MongoDB des analyses.
2. ContentService : CRUD, versioning, médias, API de restitution, journal d'audit.
3. Front : formulaires dynamiques à partir du JSON Schema, sanitisation des contenus riches.
4. Dockerfiles multi-stage, CI, base MongoDB persistante.
