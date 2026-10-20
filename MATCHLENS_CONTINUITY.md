# MATCHLENS — SOURCE DE VÉRITÉ / REPRISE DE CONVERSATION
Dernière mise à jour : 2026-10-20. Ce document prévaut sur les anciennes discussions lorsqu'elles se contredisent.

## Mission
Analyser chaque journée football + volleyball, trouver des valeurs indépendamment des bookmakers, puis proposer au plus un combiné identifié U1 si les données sont suffisantes. Objectif utilisateur : série de cinq combinés gagnants, sans promesse de résultat et sans ticket forcé. Ne jamais publier de faux signal.

## Décisions verrouillées
- **PropLine est la source unique des cotes et des marchés pour l'analyse**. Il fournit les prix bruts, PAS les probabilités ni les sélections de MatchLens. La référence PropLine est issue des bookmakers disponibles dans le flux (souvent deux) ; elle n'est pas une cote Betano.
- **Betano est uniquement la plateforme d'exécution par l'utilisateur**. Aucune capture Betano nécessaire pour élaborer U1 ; l'utilisateur vérifie la disponibilité au moment de placer son pari. L'écart d'environ 0,02 observé par l'utilisateur n'est pas garanti.
- Tennis hors périmètre. Football : buts équipe O0.5/O1.5, buts match O1.5/O2.5, cartons seulement avec arbitre officiellement désigné et profils, ainsi que autres marchés pertinents si couverts. Volley : handicaps de sets ±1.5, scores exacts en sets, domicile/extérieur et H2H.
- Analyse indépendante : dix derniers matchs **par équipe**, domicile/extérieur, qualité des adversaires, H2H, absences, contexte, horaires. Arbitres : nominations officielles et historique de cartons. Volley : unités de score vérifiées comme **sets**.
- U1 : 2 ou 3 sélections, cote totale PropLine visée 2,00–2,60 ; aucune sélection répétée sur un même match. Vérifier la corrélation des sélections et le prix réel avant toute recommandation.
- Si les données indépendantes sont insuffisantes : **« Analyse insuffisante — aucun ticket validé »**. Une shortlist REVIEW_REQUIRED n'est PAS un U1.
- Discord : shortlist quotidienne (max. 4–6), avec statut des données ; ne jamais annoncer une validation ou un ticket si les critères ne sont pas remplis. Respecter les garde-fous de publication, notamment la suspension après deux pertes consécutives.

## État vérifié le 20 octobre 2026
- Dépôt : https://github.com/DonMangano4/SportsBet_DB
- Workflow : .github/workflows/propline-ab-scan.yml ; script principal : scripts/propline_daily_scan.py ; shortlist : scripts/simple_combinations.py ; préparation : scripts/daily_preparation.py.
- GitHub Actions 39424016345 (20 octobre) : collecte OpenLigaDB et tests réussis, **mais le scan PropLine a été sauté par la garde horaire** ; aucun artefact scan-output. Ne pas qualifier cette exécution de scan complet.
- OpenLigaDB : 3 245 matchs / 23 saisons-compétitions dans ce run, 1 erreur de collecte. La quantité ne garantit pas dix matchs pertinents pour chaque équipe.
- Historique ancien de scan PropLine disponible séparément, mais les prix ne doivent jamais être présentés comme cotes en direct sans horodatage.
- L'architecture conserve publication_allowed=false tant que l'analyse indépendante n'est pas validée.
- Le code a encore des dettes : garde horaire qui empêche les tests manuels, couverture réelle des historiques, arbitres confirmés, volley, validation des probabilités A indépendantes.

## Prochaine séquence de travail
1. Permettre une exécution **manuelle à toute heure** via workflow_dispatch, sans changer l'envoi Discord automatique.
2. Produire un artefact daté avec la liste des marchés PropLine, les dix matchs de chaque équipe, et des compteurs de couverture ; afficher explicitement les manques.
3. Tester la journée, vérifier les données indépendantes et construire U1 seulement si les conditions sont réunies.
4. Étendre le volley et les nominations officielles d'arbitres, avec tests de non-régression.
5. À chaque reprise de chat : lire ce fichier ET les derniers workflows GitHub ; ne pas reposer les questions déjà tranchées. Communiquer les SHA des commits, les tests réellement exécutés et les limites.

## Résultats et discipline
Les tickets historiques sont consignés dans les données du dépôt ; ne pas reconstituer une série de victoires par supposition. L'objectif 5/5 est une ambition de suivi, pas une probabilité garantie.

## Principe d'analyse contextuelle (validé le 20 octobre)
Ne jamais lire les 10 derniers résultats comme dix observations équivalentes. Pour chaque marché de buts équipe, comparer explicitement : (1) force des adversaires précédents versus adversaire du jour ; (2) domicile/extérieur ; (3) volume de création offensive xG/tirs/grosses occasions quand disponible ; (4) résultats sous-jacents versus score final ; (5) enjeu et réaction après contre-performances, comme hypothèse à tester et non bonus automatique ; (6) absences, repos et calendrier ; (7) prix PropLine et probabilité estimée indépendamment.
Cas illustratif : Fenerbahçe 1-1 Roma puis 0-6 Aston Villa ne suffisent pas à écarter Fenerbahçe O1.5 face au Slavia Prague à domicile. Le changement de niveau d'opposition est central ; la réaction psychologique ne garantit pas deux buts.
Comparer systématiquement les buts des favoris aux buts des outsiders et classer les deux types de scénarios. Fournir 4 à 6 propositions courtes, puis un U1 prioritaire, sans forcer des probabilités fictives. Les critères de couverture servent à moduler la confiance, pas à masquer des pistes intéressantes.
