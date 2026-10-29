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

## U1 du 20 octobre 2026 — choix utilisateur, statut placé confirmé par l'utilisateur
Capture Betano fournie par l'utilisateur : Fenerbahçe SK – SK Slavia Praha, Fenerbahçe total buts PLUS DE 1,5 @1,47 ; Liverpool FC – Villarreal CF, Liverpool total buts PLUS DE 1,5 @1,42 ; double affiché @2,08 (produit arrondi 2,0874). L'utilisateur a confirmé explicitement le 20 octobre que U1 est posté sur Betano ; le montant de la mise n'a pas été communiqué. Ne pas déclarer gagné avant résultat officiel. Ces prix sont ceux de la capture Betano, pas une extraction PropLine. Référence ticket : U1. Après résultats officiels, classer gagné/perdu, noter le scénario et mettre à jour la série.

## PRIORITÉ STRUCTURANTE : INTELLIGENCE DU CONTEXTE SPORTIF
**Principe : comprendre le match AVANT de classer les marchés.** Le moteur ne doit plus sélectionner des buts d'outsiders à l'extérieur par défaut simplement parce qu'ils sont proposés par l'API ou que leurs probabilités implicites sont élevées. Mettre en compétition toutes les hypothèses crédibles, y compris buts des favoris O1.5, buts match, buts outsiders et handicaps volley.
1. **Force de l'opposition corrigée :** estimer le niveau offensif/défensif des adversaires des 5–10 matchs passés (classement/ratings/compétition/qualité réelle), puis le comparer à l'adversaire du jour. Une mauvaise performance contre un adversaire d'élite ne doit pas être extrapolée mécaniquement contre un adversaire plus faible.
2. **Domicile/extérieur et terrain :** ajuster la création offensive et la vulnérabilité défensive au lieu d'agréger tous les scores.
3. **Création versus finition :** exploiter xG, tirs cadrés, grosses occasions et qualité des occasions si disponibles. Ne pas inventer de xG lorsqu'ils manquent.
4. **Enjeu, calendrier, effectif :** compétition, importance du match, fatigue, rotation, absences vérifiées. Les « deux matchs sans victoire » sont un signal de contexte et de pression, **pas une preuve automatique** de rebond offensif.
5. **Scénarios comparés :** par match, calculer explicitement la plausibilité de favori 2+ buts, favori 1+ but, outsider 1+ but, total 2+/3+ buts, et identifier pourquoi chaque option peut échouer.
6. **Probabilité A indépendante :** à terme produire une estimation calibrée sur données historiques (avec incertitude), jamais déduite uniquement des cotes PropLine ; comparer à B (probabilité implicite dévigée) et au prix PropLine. Si données partielles, afficher confiance basse sans fabriquer une précision numérique.
7. **Restitution compréhensible :** 4–6 marchés du jour avec match, sélection, cote PropLine, argument sportif concret en une phrase et risque principal. Proposer U1 (2–3 sélections, 2,00–2,60) quand le contexte le soutient ; ne pas encombrer l'utilisateur de détails techniques. Ne jamais présenter une recommandation comme garantie.

**Exemple qui fonde cette évolution :** Fenerbahçe après Roma et Aston Villa contre Slavia Prague : adversaires précédents plus difficiles, retour à domicile, nécessité d'examiner la production offensive et le match-up défensif. Liverpool O1.5 face à Villarreal : examiner force offensive, style de l'adversaire, rotation et prix. Le pari de l'utilisateur est une hypothèse utile à tester, **pas une vérité à apprendre comme résultat**.

### Critères de réussite de l'implémentation
- Le code calcule des indicateurs de force d'opposition, domicile/extérieur, forme de création, contexte et incertitude par marché, avec sources traçables et tests unitaires.
- Une comparaison automatique « favori 2+ » vs « outsider 1+ » existe sur les mêmes affiches ; le classement n'est pas limité aux marchés ayant les plus longues séries brutes.
- Tests de régression sur Fenerbahçe–Slavia et Liverpool–Villarreal (fixtures historiques figées, sans présupposer le résultat).
- Une journée test affiche U1 et 4–6 alternatives clairement motivées, ou indique honnêtement les marchés absents. Les décisions ne reposent pas sur une psychologie supposée.
- Les changements de documentation **ne valent pas** implémentation : chaque capacité doit être marquée codée / testée / opérationnelle.

### État d'avancement de cette priorité au 20 octobre
- **Documenté : oui.**
- **Moteur de contextualisation et tests dédiés : non encore implémentés.**
- **U1 Betano proposé par l'utilisateur : oui ; placement confirmé par l'utilisateur, résultat en attente.**

## Reprise prévue le 21 octobre 2026
Reprendre le scan des matchs et des marchés PropLine avec une comparaison sportive explicite favoris/outsiders, force des adversaires, domicile/extérieur, création d'occasions et contexte. Fournir 4–6 propositions claires et U2 prioritaire si pertinent. Important : la nouvelle logique contextuelle est documentée mais **pas encore implémentée dans le code** ; ne pas prétendre qu'elle est automatiquement opérationnelle avant développement et tests. Suivre séparément le résultat officiel de U1 du 20 octobre.

## Retour utilisateur du 21 octobre — double validation des scénarios du 20 octobre
L'utilisateur signale que les deux jambes du combiné alternatif proposé initialement (Portsmouth O0.5 but équipe contre Wolves @1.617 et Bodø/Glimt O0.5 but équipe contre Napoli @1.408 ; cote indicative 2.28) ont également marqué, en plus de son U1 Fenerbahçe O1.5 + Liverpool O1.5 @2.08. **Le combiné alternatif n'a pas été signalé comme joué** : conserver en observation / simulation, pas dans les gains réels. Scores officiels à vérifier avant d'enregistrer comme résultat certifié.
Leçon essentielle : ne pas basculer vers un biais automatique « favoris uniquement ». Tester côte à côte favoris 2+ buts et outsiders 1+ but, comparer contexte, probabilité indépendante, risques et prix. Deux combinaisons gagnantes sur une journée ne démontrent pas une méthode prédictive fiable ; conserver aussi les échecs pour un suivi non biaisé.

## Décision architecture du 21 octobre — collecte brute séparée de l'intelligence sportive
Décision utilisateur : ne rien écarter de la collecte PropLine en amont. Conserver toutes les compétitions (y compris PlusLiga/TAURON Liga/I Liga polonaises si présentes chez le fournisseur), tous les matchs, marchés, lignes, cotes, bookmakers et horodatages, avec couverture et raisons d'absence explicites. L'analyse du contexte sportif (10 matchs, niveau d'opposition, domicile/extérieur, effectifs, arbitres et ratios par ligne, sets volley) doit être un module indépendant de la collecte. Les filtres de shortlist et le stop publication s'appliquent UNIQUEMENT à la recommandation, jamais à l'archivage brut. Ne pas confondre « non affiché dans la shortlist » et « absent du fournisseur ».
Capture Betano U2 cartons (non joué, mise 0,00 EUR) : Real Madrid–RB Leipzig Over 3.5 cartons @1.78 ; Lille–Galatasaray Over 3.5 @1.60 ; Real Betis–Feyenoord Over 3.5 @1.47 ; triple affiché @4.18 (produit 4.18896). Vérifier arbitres et ratios par seuil, profils disciplinaires des deux équipes et contextes avant recommandation. Cotes issues de capture Betano, non de PropLine.

## U2 confirmé par utilisateur — 21 octobre 2026
Ticket U2 déclaré placé par utilisateur (confirmation explicite dans conversation). Sélections Betano : Real Madrid–RB Leipzig, total cartons Over 2.5 @1.35 ; Lublin–Trefl Gdańsk, Lublin handicap sets -1.5 @1.45 ; Inter Milan–Shakhtar Donetsk, total buts match Over 1.5 @1.24. Cote combinée affichée @2.42 (produit 2.4273, écart d'arrondi). Mise non communiquée : ne pas inventer. Résultat en attente. Ne pas enregistrer comme gagnant/perdant avant résultats officiels. L'ancienne capture indiquait 0 EUR avant placement, ne pas l'interpréter comme mise définitive.

## Clôture U2 — 22 octobre 2026 (résultats communiqués par utilisateur)
U2 CONFIRMÉ PERDANT ; mise standard MatchLens 50 EUR ; cote Betano affichée 2.42 ; résultat net -50 EUR ; série de victoires revenue à 0. Détails : Lublin–Trefl Gdańsk 3-0, handicap Lublin -1.5 set @1.45 GAGNANT ; Real Madrid–RB Leipzig 2 cartons jaunes au total, over 2.5 cartons @1.35 PERDANT ; Inter–Shakhtar 1-0, over 1.5 but match @1.24 PERDANT. Résultats selon utilisateur, ne pas les confondre avec vérification indépendante. Postmortem : ne pas déduire un over cartons d'une simple moyenne arbitre ; intégrer équipes, contexte et distribution au seuil ; ne pas assimiler faible cote à sécurité ; documenter incertitude et prix. Ne pas augmenter les mises pour rattrapage.

## 22 octobre — couverture des matchs proposés par l'utilisateur (V1)
Exemples Betano hors shortlist initiale : Juventus–Rennes Juventus +1.5 but @1.47 ; Bournemouth–AC Milan Milan +0.5 but @1.37 (double @2.01) ; Radomka Radom F–Stal Mielec F handicaps Radomka -1.5 @1.93, Stal Mielec +1.5 @1.78. Ces cotes sont des captures utilisateur, pas des cotes PropLine. Exigence permanente : rapprocher chaque match Betano cité avec l'inventaire brut PropLine (nom normalisé, date, ligue, sport), classer explicitement PRESENT_PRICED / PRESENT_UNPRICED / PROVIDER_ABSENT / MAPPING_UNRESOLVED, puis conserver tous les matchs et marchés dans les exports indépendamment du ranking. Ne jamais déduire de l'absence dans la shortlist l'absence du fournisseur. Le correctif du scanner volley conserve désormais les matchs découverts même sans handicap proposé, avec motif de couverture. Restent à implémenter : audit automatisé de rapprochement externe et recherche exhaustive des marchés football par événement, y compris vérification des limites du catalogue fournisseur. Ne pas déclarer la couverture complète avant ces vérifications.


## W1 — 23 octobre 2026 — résultat communiqué le 24 octobre
Ticket W1 confirmé joué par l'utilisateur : double mixte Betano, Stuttgart–Borussia Mönchengladbach Stuttgart plus de 1.5 but équipe @1.25 ; Frýdek-Místek (F)–České Budějovice (F) Frýdek-Místek handicap sets -1.5 @1.75. Cote combinée affichée @2.19 ; mise standard 50 EUR. Résultats communiqués par l'utilisateur : Stuttgart perd 2-3, mais marque bien 2 buts, donc sélection GAGNANTE ; Frýdek-Místek gagne 3-1, donc handicap -1.5 set GAGNANT. W1 GAGNANT, retour théorique à cote affichée 109.50 EUR, bénéfice net +59.50 EUR (le produit non arrondi 1.25 × 1.75 = 2.1875, soit retour 109.375 EUR, 109.38 EUR arrondi ; retenir le montant réellement réglé par Betano dès confirmation). Source résultats : utilisateur ; ne pas prétendre à vérification officielle indépendante. Important : juger les marchés choisis, pas le vainqueur du match ; une équipe peut perdre 2-3 tout en validant son over 1.5 buts. Ne pas déclarer le site mis à jour sur la seule base de cette note.


## W2 — 24 octobre 2026 — placé, en attente des résultats
L'utilisateur confirme explicitement « C'est joué » pour le triple Betano figurant sur sa capture : Karlovarsko–Dukla Liberec, Karlovarsko handicap sets -1.5 @1.47 ; Portsmouth–Millwall, plus de 1.5 but dans le match @1.32 ; RB Leipzig–SV Elversberg, RB Leipzig plus de 1.5 but équipe @1.28. Cote combinée affichée Betano @2.48. Statut EN COURS ; aucune issue présumée. La dernière capture avant placement indiquait 0.00 EUR ; mise effectivement placée NON CONFIRMÉE, malgré la mise habituelle de 50 EUR. À titre de simulation uniquement, 50 EUR × 2.48 = 124 EUR de retour et +74 EUR de profit. Les prix sont issus de la capture Betano. Ne pas déclarer la base live ou la page d'accueil synchronisées sur la seule base de cette note.


## W3 — 25 octobre 2026 — confirmé joué
L'utilisateur confirme W3 « validé comme d'habitude » : mise habituelle 50 EUR, statut EN COURS. Triple Betano selon les cotes transmises : Inter–Fiorentina Inter plus de 1.5 but équipe @1.34 ; Marseille–Le Havre Marseille plus de 1.5 but équipe @1.45 ; Genoa–Venezia plus de 1.5 but dans le match @1.33. Cote calculée 1.34×1.45×1.33=2.58419, soit environ @2.58 ; cote combinée effectivement affichée au placement non communiquée. À @2.58 : retour potentiel 129 EUR et profit potentiel 79 EUR. Résultats non encore communiqués, ne pas clôturer avant vérification. Ce document ne garantit pas synchronisation avec API/site MatchLens.


## Clôture W3 — 25 octobre 2026 — résultats communiqués par utilisateur
W3 PERDANT, mise 50 EUR, résultat net -50 EUR. Inter–Fiorentina 2-1 : Inter plus de 1.5 but équipe @1.34 GAGNANT. Marseille–Le Havre 4-3 : Marseille plus de 1.5 but équipe @1.45 GAGNANT. Genoa–Venezia 1-0 : plus de 1.5 but match @1.33 PERDANT. Résultats déclarés par l'utilisateur, non présentés comme vérification officielle indépendante. Leçon : le troisième choix Genoa avait été signalé comme fragile, sans avantage probabiliste fiable démontré ; ne pas compléter mécaniquement un triple pour atteindre une cote cible. W3 est clôturé comme perdant dans ce suivi documentaire, sans présumer de la synchronisation du site MatchLens.


## X1 — 26 octobre 2026 — confirmé joué, résultats en attente
L'utilisateur confirme explicitement « X1 VALIDÉ » pour son dernier triple Betano : Séville–Osasuna plus de 1.5 but dans le match @1.42 ; Walsall–Salford Walsall plus de 0.5 but équipe @1.32 ; PSG–Lyon PSG plus de 1.5 but équipe @1.28. Cote combinée affichée @2.39. Statut EN COURS. Dernière capture avant placement indiquait 0 EUR ; mise réelle non encore confirmée (mise habituelle 50 EUR). À 50 EUR, retour potentiel 119.50 EUR, profit potentiel +69.50 EUR. Ne pas présumer des résultats ni de la synchronisation de la base live MatchLens.


## Clôture X1 — résultats communiqués le 27 octobre 2026
X1 GAGNANT selon les résultats rapportés par l'utilisateur : Séville–Osasuna 2-0, plus de 1.5 but match @1.42 GAGNANT ; Walsall–Salford 2-4, Walsall plus de 0.5 but équipe @1.32 GAGNANT ; PSG–Lyon 2-0, PSG plus de 1.5 but équipe @1.28 GAGNANT. Cote combinée affichée Betano @2.39. Mise réelle toujours non confirmée explicitement : 50 EUR est la mise habituelle et non une preuve de règlement. Si mise 50 EUR, retour 119.50 EUR et bénéfice net +69.50 EUR. Leçon : évaluer le seuil de buts d'équipe, non le résultat de victoire/défaite ; Walsall marque deux buts malgré la défaite. Résultats fournis par l'utilisateur, sans vérification officielle indépendante. Suivi documentaire uniquement, ne pas présumer de la mise à jour de la base du site.


## Confirmation mise X1 — 27 octobre 2026
L'utilisateur répond « Toujours » à la demande de confirmation de la mise de 50 EUR : mise X1 CONFIRMÉE 50 EUR. X1 gagnant à la cote combinée Betano affichée @2.39 : retour 119.50 EUR, bénéfice net +69.50 EUR. Conserver la mise habituelle à 50 EUR sans augmentation automatique. Ne pas présumer que le site live est synchronisé.


## X2 — 27 octobre 2026 — ticket transmis et clôturé le 28 octobre
Double final transmis par Anthony : AS Roma–Cagliari Roma plus de 1,5 but équipe @1,44 ; Torino–Como Torino plus de 0,5 but équipe @1,42. Mise habituelle confirmée 50 EUR. Scores vérifiés : Roma–Cagliari 4–2 (AS Roma / Lega Serie A) ; Torino–Como 1–3 (Torino FC / Lega Serie A). Deux sélections GAGNANTES. X2 GAGNANT. Cote théorique affichée 2,04 ; produit exact des deux cotes 2,0448 conservé pour calculer le retour théorique de 102,24 EUR et +52,24 EUR net. Ce calcul n'est pas une confirmation de paiement Betano. Import idempotent ajouté au site ; création/réparation au prochain chargement authentifié, sans réinitialisation de données.


## X3 — 28 octobre 2026 — clôturé le 29 octobre
Ticket final reconstitué depuis la capture image(20261028-131939).png : FC Porto–Académico de Viseu, Porto plus de 1,5 but équipe @1,50 ; Venezia–Inter, Inter plus de 1,5 but équipe @1,33. Anthony ajoute explicitement Milan–Bologna plus de 1,5 but match @1,37 et valide X3. Produit théorique 2,73315 (affiché 2,73), cote globale au placement non confirmée. Mise habituelle 50 EUR. Résultats vérifiés : Porto 1–0 Académico (RTP), Venezia 0–2 Inter (Inter officiel), Milan 2–4 Bologna (Bologna officiel). Porto PERDANT, les deux autres GAGNANTS ; X3 PERDANT, net −50 EUR. Fin de série X après deux victoires. Import idempotent ajouté ; exécution au prochain chargement authentifié. Ne pas confondre une victoire d’équipe avec la validation de son over 1,5 but.
