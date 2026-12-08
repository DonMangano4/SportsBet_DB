# Déployer MatchLens sur ton propre compte Cloudflare (sans ChatGPT)

Tout est gratuit pour un usage perso (Workers + D1 + Access jusqu'à 50 utilisateurs). Durée : 20–30 min. À faire sur ton ordinateur, dans le dossier du projet (Node ≥ 22.13).

## Voie rapide : déploiement automatique par GitHub (recommandé)
Une fois les deux secrets ajoutés, GitHub crée la base, applique les migrations et déploie à chaque mise à jour de `main`
(workflow « Deploy Cloudflare »). Rien à installer sur ton ordinateur.
1. Crée un compte gratuit sur https://dash.cloudflare.com. Ton **Account ID** s'affiche dans la barre latérale droite de l'accueil.
2. Crée un jeton : *Mon profil → Jetons API → Créer un jeton → modèle « Modifier les Cloudflare Workers »*. Ajoute la permission *Compte → D1 → Modifier*. Copie le jeton (il ne s'affiche qu'une fois).
3. GitHub → dépôt → *Settings → Secrets and variables → Actions → Secrets* : ajoute `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`.
4. Onglet *Actions → Deploy Cloudflare → Run workflow*. L'adresse du site apparaît dans le journal (`…workers.dev`). Le site reste fermé à tous tant que l'étape suivante n'est pas faite.
5. Protège le site avec Access (étapes 2 et 5 plus bas), puis dans *Settings → Secrets and variables → Actions → Variables* ajoute `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` et `ADMIN_EMAIL`, et relance le workflow.

Les étapes manuelles ci-dessous restent valables si tu préfères déployer depuis ton ordinateur.

---

## 0. Sauvegarde de l'ancien site (avant toute chose)
Connecté à l'ancien site, ouvre `https://<ancien-site>/api/tickets` et enregistre la page en `sauvegarde.json`.

## 1. Compte et connexion
1. Crée un compte sur https://dash.cloudflare.com (gratuit).
2. `npm ci`
3. `npx wrangler login` (le navigateur s'ouvre, accepte).

## 2. Activer Zero Trust (nécessaire pour Access)
Dashboard → **Zero Trust** → choisis un nom d'équipe (ex. `anthony`) et le plan **Free**. Ton domaine d'équipe est `anthony.cloudflareaccess.com`.

## 3. Créer la base de données
```sh
npx wrangler d1 create matchlens
```
Copie le `database_id` affiché dans `wrangler.jsonc` (remplace `00000000-…`). Puis :
```sh
npm run db:migrate:remote
```
(Optionnel) Reprendre ta sauvegarde, sur la base neuve, avant la première visite :
```sh
npm run db:import-backup -- sauvegarde.json
npx wrangler d1 execute DB --remote --file import-backup.sql
```
L'historique des ~60 jours est de toute façon rechargé automatiquement depuis le code ; la sauvegarde sert pour les tickets ajoutés à la main.

## 4. Premier déploiement
```sh
npm run deploy
```
Note l'adresse `https://matchlens.<ton-compte>.workers.dev`. **Tant que l'étape 5 n'est pas faite, le site refuse tout le monde** (c'est voulu).

## 5. Protéger le site avec Access (connexion par e-mail)
1. Zero Trust → **Access → Applications → Add an application → Self-hosted**.
2. Domaine : `matchlens.<ton-compte>.workers.dev`. Identity provider : **One-time PIN** (code reçu par e-mail).
3. Policy : *Allow* → *Emails* → ton adresse uniquement.
4. Une fois créée, ouvre l'application et copie son **Application Audience (AUD) Tag**.
5. Dans `wrangler.jsonc`, renseigne `vars` :
   - `CF_ACCESS_TEAM_DOMAIN` : `anthony.cloudflareaccess.com`
   - `CF_ACCESS_AUD` : l'AUD Tag copié
   - `ADMIN_EMAIL` : ton e-mail
6. `npm run deploy` à nouveau. Ouvre le site : saisis ton e-mail, entre le code reçu.

Sécurité : le Worker revérifie lui-même le jeton Access (signature, audience, émetteur, expiration). Un accès direct sans jeton valide ou un en-tête falsifié donne 401.

## 6. Scans Python (GitHub Actions)
Ils ne dépendent pas d'Access ni de ChatGPT. Aucune modification nécessaire.

## Aperçu local
`npm run preview:local` → http://localhost:3000 (crée `.dev.vars`, base simulée locale, aucun compte).

## Coupure avec ChatGPT
Une fois le nouveau site validé, tu peux archiver l'ancien site côté ChatGPT. Le code n'en dépend plus (aucun en-tête `oai-*`, plus de `.openai/`).
