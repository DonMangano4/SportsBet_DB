# MatchLens

Application privée de suivi et de documentation des combinés football et volleyball. L’analyse se fait dans le chat ; le site conserve les tickets, résultats, statistiques et leçons.

## Application

- `app/matchlens-app.tsx` : tableau de bord, historique, statistiques et administration.
- `app/api/tickets/` : tickets et imports historiques idempotents, conservés pour ne pas perdre les données.
- `app/v2-data/` et `app/api/v2-data/` : données OpenLigaDB et diagnostics de couverture.
- `app/api/billing/` : fonctions de paiement existantes.
- `public/club-logos/` et `public/data/` : écussons et calendrier.
- `db/` et `drizzle/` : schéma et migrations. Ne pas supprimer ni réinitialiser la base.
- `.openai/hosting.json` : identité du site et bindings D1/R2 existants.

## Analyse quotidienne

Le seul workflow de préparation Discord est **`propline-ab-scan.yml`**. Il couvre football et volley, conserve au maximum deux bookmakers par marché, puis collecte les historiques et les sources d’arbitres. Le lancement programmé vise 10 h, heure de Bruxelles.

Pour préparer une date sans envoyer de message, lancer ce workflow manuellement avec `target_date=AAAA-MM-JJ` et `send_discord=false`. Pour envoyer le rapport dans Discord, choisir `send_discord=true`. Les clés restent dans GitHub Actions Secrets.

Autres workflows conservés :

| Workflow | Fonction |
|---|---|
| `v2-free-data.yml` | Collecte gratuite OpenLigaDB |
| `v2-validation.yml` | Vérifications V2 |
| `volleyball-history-check.yml` | Diagnostic manuel des historiques volley officiels |

La préparation ne publie aucun ticket. Les données manquantes restent explicites. Le volley automatisé couvre actuellement les saisons régulières italiennes féminines A1/A2 ; les autres compétitions, les effectifs et les confirmations d’arbitres demandent encore une vérification.

## Méthodologie et documentation

- [Méthode](.openai/BETTING_METHOD.md)
- [Leçons et état du moteur](data/methodology-lessons.json) : source unique des règles structurées.
- [Préparation quotidienne](docs/daily-preparation.md)
- [Données V2](docs/v2-free-data.md)
- [Relance Discord avec cron-job.org](docs/cron-job-org-discord.md)

## Développement et vérification

Prérequis : Node.js >=22.13, Python 3.11+, Linux avec GNU timeout.

```sh
npm run install:ci
npm run build
python3 -m unittest discover -s tests -p 'test_*.py'
```

`npm test` construit l’application et exécute les tests Python hors ligne. `npm run dev` lance le développement ; `npm run db:generate` génère des migrations après une modification intentionnelle du schéma.

L’authentification utilise les helpers serveur de `app/chatgpt-auth.ts` et les en-têtes injectés par Sites. Les routes de connexion sont gérées par la plateforme. Ne pas ajouter de secrets dans Git.

Le nettoyage supprime les anciens scanners Discord concurrents, le scanner The Odds API abandonné, ses résultats périmés, le workflow de patch ponctuel et les images de fond inutilisées. Les versions antérieures restent accessibles dans l’historique Git.
