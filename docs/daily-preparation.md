# Préparation quotidienne pour l’analyse dans le chat

MatchLens sert à publier et documenter les décisions finales. La préparation ne publie aucun ticket et ne modifie aucune base de données.

## Utilisation

Le workflow `PropLine A-B complete daily scan` conserve son horaire de 10 h à Bruxelles. Les deux heures UTC prévues couvrent les changements d’heure ; le scanner ne travaille qu’à 10 h locale pour les exécutions planifiées.

`Run workflow` permet de choisir `target_date` (AAAA-MM-JJ, vide = journée actuelle à Bruxelles). `send_discord` est désactivé par défaut pour les tests manuels. Les envois planifiés continuent à utiliser le webhook existant.

Le workflow `Daily preparation preview (football + volleyball)` lance un test pour le 15 octobre 2026 lors de son ajout et accepte ensuite une date en lancement manuel. Il n’a pas de secret Discord et ne publie rien.

## Sorties

- `propline-ab-latest.json` : cotes de référence sur maximum deux bookmakers, B dévigée par bookmaker, estimations expérimentales du scanner.
- `daily-preparation.json` : inventaire de la journée entière (00 h à 24 h, Europe/Brussels), matchs sans cote inclus, historique et H2H récupérés, données manquantes et écarts de calendrier.
- `daily-preparation.md` : tableau complet lisible dans le résumé du run GitHub et dans les artifacts.

Les historiques contiennent au maximum dix matchs terminés, antérieurs à la date de collecte et à la journée analysée, dédupliqués et triés. Ils couvrent les résultats retournés par PropLine et les championnats domestiques des CSV Football-Data déjà téléchargés. Les sources et la couverture sont indiquées dans chaque historique. Une absence de H2H ne signifie pas absence de confrontations passées. Les scores volley ne sont pas présumés être des sets.

Les cartes, profils d’arbitres, compositions, absences et confirmation Betano restent des vérifications de source. Aucun historique incomplet n’est complété artificiellement. Les étiquettes expérimentales BET du scanner ne constituent pas une décision finale ; le rapport de préparation reste `INCOMPLETE_ANALYSIS` tant que les contrôles ne sont pas documentés dans le chat.

## Flashscore

`data/fixture-references/2026-10-15.json` contient un relevé daté de pages publiques examinées dans le chat : 36 matchs européens de football et six rencontres de volley. Cette référence est partielle à l’échelle mondiale et doit être recontrôlée pour les horaires et reports. Ce n’est pas un scraper Flashscore automatique ni une preuve de couverture totale.

Le rapport indique les rencontres non rapprochées avec PropLine. Certaines différences peuvent venir des noms des équipes. Les autres compétitions PropLine sont toujours scannées, sans se limiter au relevé Flashscore.

## Préservation

Seuls workflows, scripts de collecte, tests et documentation sont concernés. Aucun changement de schéma, migration, ticket ou sélection historique. La méthode de `.openai/BETTING_METHOD.md` reste la référence ; une collecte incomplète n’est pas un verdict NO BET.

## Referee appointments / cards gate
The daily scan downloads public source snapshots concurrently (UEFA, Law 5, Premier League, Ligue 1, AIA, RFEF, DFB). HTTP failures are recorded without failing the odds scan. Snapshots and their retrieval timestamps appear in scan-output/referee-sources/index.json and in the preparation report. A successful download is not a verified appointment. Automated match/name extraction is not yet implemented.

Optional verified feed: data/referee-appointments/YYYY-MM-DD.json, array of objects containing event_id (PropLine), sport="football", date, name, source_url (HTTPS official host), verified_at (timezone-aware ISO timestamp) and official_verified=true. The checker rejects wrong dates/events, duplicates, nonofficial hosts, future checks and checks older than 24 hours. Recheck appointments before placing bets because substitutions remain possible.

Without confirmed evidence: PENDING_OFFICIAL_CONFIRMATION. After confirmation: PROFILE_REVIEW_REQUIRED. Both statuses keep selection_allowed=false until independent referee/team profiles, A/B, context and bookmaker card-counting rules are reviewed in chat. All card market lines remain visible in the manual queue. No database or historical-ticket writes.
