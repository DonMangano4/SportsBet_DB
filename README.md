# MatchLens

Application privée de suivi et de documentation des combinés football et volleyball. L’analyse se fait dans le chat ; le site conserve les tickets, résultats, statistiques et leçons.

## Application

- `app/matchlens-app.tsx` : tableau de bord, historique, statistiques et administration.
- `app/api/tickets/` : tickets et imports historiques idempotents, conservés pour ne pas perdre les données.
- `scripts/v2_*.py` et `docs/v2-free-data.md` : collecte OpenLigaDB (l'ancienne interface `app/v2-data/` a été retirée).
- `app/api/billing/` : fonctions de paiement existantes.
- `public/club-logos/` et `public/data/` : écussons et calendrier.
- `db/` et `drizzle/` : schéma et migrations. Ne pas supprimer ni réinitialiser la base.
- `wrangler.jsonc` : configuration Cloudflare (Worker, base D1 `DB`, variables Access). Déploiement : [docs/cloudflare.md](docs/cloudflare.md).

## Analyse quotidienne

Le seul workflow de préparation Discord est **`propline-ab-scan.yml`**. Il couvre football et volley, conserve au maximum deux bookmakers par marché, puis collecte les historiques et les sources d’arbitres. Le lancement programmé vise 10 h, heure de Bruxelles.

Pour préparer une date sans envoyer de message, lancer ce workflow manuellement avec `target_date=AAAA-MM-JJ` et `send_discord=false`. Pour envoyer le rapport dans Discord, choisir `send_discord=true`. Les clés restent dans GitHub Actions Secrets.

Autres workflows conservés :

| Workflow | Fonction |
|---|---|
| `v2-free-data.yml` | Collecte gratuite OpenLigaDB |
| `tests.yml` | Tests Python et TypeScript hors ligne à chaque push et pull request |
| `volleyball-history-check.yml` | Diagnostic manuel des historiques volley officiels |

La préparation ne publie aucun ticket. Les données manquantes restent explicites. Le volley automatisé couvre actuellement les saisons régulières italiennes féminines A1/A2 ; les autres compétitions, les effectifs et les confirmations d’arbitres demandent encore une vérification.

## Méthodologie et documentation

- [Méthode](docs/BETTING_METHOD.md)
- [Leçons et état du moteur](data/methodology-lessons.json) : source unique des règles structurées.
- [Préparation quotidienne](docs/daily-preparation.md)
- [Données V2](docs/v2-free-data.md)
- [Relance Discord avec cron-job.org](docs/cron-job-org-discord.md)

## Aperçu local

```sh
npm install
npm run preview:local     # puis ouvrir http://localhost:3000
```

Le script (`scripts/local-preview.mjs`) lance l'app avec une base simulée stockée dans `.wrangler/` (ignorée par git), crée les tables, ajoute l'identité administrateur que la plateforme injecte en ligne, et recharge tout l'historique depuis le code. Il ne touche jamais aux données en ligne. Pour repartir de zéro, supprimer le dossier `.wrangler/`. Node >= 22.13 ; fonctionne sous Windows, macOS et Linux.

## Mesure de la méthode

La page **Statistiques** affiche un panneau « Fiabilité statistique » (`app/leg-reliability.tsx`, calculs dans `lib/leg-stats.ts`) :

- taux de réussite réel de chaque famille de marché contre la probabilité implicite de ses cotes, avec intervalle de confiance de Wilson à 95 % ;
- aucune conclusion sous 30 jambes réglées par marché ;
- probabilité d'enchaîner cinq tickets gagnants au taux observé ;
- score de Brier (modèle contre marché) et CLV moyen dès que ces mesures sont enregistrées.

Pour alimenter Brier et CLV, enregistrer par jambe, avant le pari, `model_probability` (A) et `market_probability` (B dévigée), puis `odds_taken` et `closing_odds` :

```sh
curl -X PATCH /api/tickets/<ticket_id> -H 'content-type: application/json' \
  -d '{"selectionId": 123, "analytics": {"modelProbability": 0.78, "marketProbability": 0.72, "oddsTaken": 1.45, "closingOdds": 1.40}}'
```

Les colonnes viennent de la migration `drizzle/0004_leg_analytics.sql` : l'appliquer à la base D1 avant d'utiliser ces champs. Les imports existants ne les touchent pas.

## Paper trading : suivre tout ce que la méthode aurait joué

Seuls les tickets réellement joués sont en base, ce qui donne quelques dizaines de jambes. Pour atteindre l'échantillon nécessaire, chaque scan écrit aussi `scan-output/shadow-picks.json` (`scripts/shadow_picks.py`) : la shortlist du jour (`source: shortlist`) et les candidats `BET`/`WATCH` du scan (`source: scan`, 60 par jour au plus), avec la probabilité du modèle, celle du marché dévigée et la cote vue.

1. Télécharger l'artefact du workflow « PropLine A/B scan ».
2. Dans **Statistiques** (admin), ouvrir « Importer le fichier shadow-picks.json » et coller le contenu. L'import est idempotent : un second import du même jour n'ajoute aucun doublon, ne change pas la cote déjà enregistrée et n'écrase jamais un résultat réglé.
3. Régler chaque pick après le match avec ✓ / × / — (annulé ou reporté).

Le panneau « Résultats des picks suivis » applique les mêmes statistiques que pour les tickets joués (taux réel contre implicite, intervalle à 95 %, Brier, CLV). Le périmètre « Shortlist du jour » reflète ce que la méthode jouerait ; « Shortlist + candidats du scan » augmente le volume. La table vient de la migration `drizzle/0005_shadow_picks.sql`, à appliquer avant le premier import. API : `GET`/`POST /api/shadow-picks`, `PATCH`/`DELETE /api/shadow-picks/<id>` (administrateur uniquement).

## Configuration

| Variable | Rôle |
|---|---|
| `ADMIN_EMAIL` | Adresse autorisée à créer, régler et supprimer des tickets (`lib/admin.ts`). Tant qu'elle n'est pas définie, un repli est utilisé ; une fois définie, supprimer `FALLBACK_ADMIN_EMAIL` de `lib/admin.ts` pour retirer l'adresse du dépôt. |

## Tests

```sh
npm run test:py   # moteur de scan, shortlist, collecteurs
npm run test:ts   # performance, historique, statistiques par jambe
npm test          # build + les deux suites
```

Le workflow `tests.yml` exécute les deux suites à chaque push et pull request. Le classement de la shortlist et des combinés suit l'EV mesurée (A × cote − 1), jamais la proximité d'une cote « confortable ».

## Développement et vérification

Prérequis : Node.js >=22.13, Python 3.11+.

```sh
npm ci
npm run build
python3 -m unittest discover -s tests -p 'test_*.py'
```

`npm test` construit l’application et exécute les tests Python hors ligne. `npm run dev` lance le développement ; `npm run db:generate` génère des migrations après une modification intentionnelle du schéma.

L’authentification passe par Cloudflare Access : `app/auth.ts` vérifie la signature, l’émetteur, l’audience et l’expiration du jeton (`lib/access-jwt.ts`) ; sans configuration, l’accès est refusé. Aperçu local : `npm run preview:local` (identité fictive via `.dev.vars`, active uniquement sur localhost). Aucun secret dans Git.

Le nettoyage supprime les anciens scanners Discord concurrents, le scanner The Odds API abandonné, ses résultats périmés, le workflow de patch ponctuel et les images de fond inutilisées. Les versions antérieures restent accessibles dans l’historique Git.
