# Déclencher l’analyse Discord chaque jour avec cron-job.org

Cette procédure permet à **cron-job.org** de lancer le workflow GitHub Actions `propline-ab-scan.yml` chaque jour à **10 h 30 (Europe/Brussels)**. Le workflow GitHub utilise ensuite les secrets du dépôt pour envoyer son analyse sur Discord.

## 1. Prérequis

- Le workflow existe dans `.github/workflows/propline-ab-scan.yml`.
- Le workflow accepte un lancement manuel :

```yaml
on:
  workflow_dispatch:
```

- Le webhook Discord reste enregistré dans les **GitHub Actions Secrets**. Il ne doit jamais être copié dans cron-job.org.
- Créer un **Fine-grained personal access token** limité au dépôt `DonMangano4/SportsBet_DB`, avec la permission **Actions: Read and write**.

> Ne jamais enregistrer le token GitHub dans ce dépôt.

## 2. Créer le dossier cron-job.org

Dans **Folders**, créer :

- **Nom** : `MatchLens`
- **Description** : `Automatisations quotidiennes du site MatchLens`

## 3. Paramètres communs du job

- **Titre** : `MatchLens – Analyse Discord 10h30`
- **URL** :

```text
https://api.github.com/repos/DonMangano4/SportsBet_DB/actions/workflows/propline-ab-scan.yml/dispatches
```

- **Folder** : `MatchLens`
- **Activer la tâche** : oui
- **Sauvegarder les réponses dans l’historique** : oui pendant la phase de contrôle
- **Fréquence** : tous les jours à `10:30`
- **Fuseau horaire individuel** : `Europe/Brussels`

Expression cron équivalente :

```cron
30 10 * * *
```

## 4. Paramètres avancés

### Méthode HTTP

```text
POST
```

### Headers

| Nom | Valeur |
|---|---|
| `Accept` | `application/vnd.github+json` |
| `Authorization` | `Bearer VOTRE_TOKEN_GITHUB` |
| `X-GitHub-Api-Version` | `2022-11-28` |
| `Content-Type` | `application/json` |

### Corps brut de la requête

```json
{
  "ref": "main",
  "inputs": { "send_discord": true }
}
```

## 5. Tester

Utiliser **Exécuter maintenant** dans cron-job.org.

Le résultat attendu est :

```text
204 No Content
```

Le statut `204` confirme que GitHub a accepté la demande de lancement. Il ne confirme pas encore que tout le workflow est terminé.

Vérifier ensuite :

1. **GitHub → SportsBet_DB → Actions** ;
2. ouvrir le workflow **propline-ab-scan** ;
3. vérifier que le dernier run se termine en succès ;
4. vérifier la réception du message dans le canal Discord prévu.

## 6. Diagnostic rapide

- **204** : déclenchement accepté.
- **401** : token absent, invalide ou expiré.
- **403** : permission `Actions: Read and write` manquante ou token non autorisé sur le dépôt.
- **404** : nom du dépôt, branche ou fichier workflow incorrect ; peut également indiquer que le token n’a pas accès au dépôt privé.
- **422** : le workflow ne contient pas `workflow_dispatch`, la branche `main` n’existe pas ou le corps JSON est incorrect.

Le scan GitHub est déjà programmé à 10 h, heure belge. Utiliser cron-job.org comme relance facultative ; ne pas activer les deux horaires si un seul rapport est souhaité. Un lancement manuel sans `send_discord: true` prépare les artifacts sans envoyer de message.
