import { env } from "cloudflare:workers";
import { getUser } from "@/app/auth";
import { adminEmail, isAdminEmail } from "@/lib/admin";
import { normaliseLegLabels, normaliseStoredLegLabels } from "@/lib/market-labels";

type SelectionInput = {
  sport: string; league?: string; eventName: string; marketType: string; direction?: string; line?: number | null;
  selectionLabel: string; odds: number; status?: string; score?: string; referee?: string; confidence?: number | null;
  valueScore?: number | null; rationale?: string;
  builderComponents?: Array<{ marketType: string; selectionLabel: string; direction?: string; line?: number | null }>;
};
type TicketInput = {
  externalId?: string; ticketDate: string; ticketTime?: string; title: string; sport?: string;
  status?: string; totalOdds?: number; stake?: number | null; source?: string; note?: string;
  selections: SelectionInput[];
};

const seedTickets: TicketInput[] = [
  { externalId: "capture-2026-08-28", ticketDate: "2026-08-28", title: "Combiné du 28/08", status: "won", totalOdds: 2.55, source: "capture", selections: [
    { sport: "Football", eventName: "Crystal Palace FC – Manchester City", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.23, status: "won", score: "1-4" },
    { sport: "Football", eventName: "AC Milan – Venezia FC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AC Milan +1,5 but", odds: 1.57, status: "won", score: "2-0" },
    { sport: "Football", eventName: "FC Bayern München – VfB Stuttgart", marketType: "Bet Builder", selectionLabel: "Bayern gagne + moins de 6,5 buts", odds: 1.32, status: "won", score: "5-1", builderComponents: [
      { marketType: "Résultat du match", selectionLabel: "FC Bayern München gagne" },
      { marketType: "Buts match", selectionLabel: "Moins de 6,5 buts", direction: "Moins de", line: 6.5 },
    ] },
  ] },
  { externalId: "capture-2026-08-29", ticketDate: "2026-08-29", title: "Combiné du 29/08", status: "lost", totalOdds: 3.09, source: "capture", selections: [
    { sport: "Football", eventName: "AC Fiorentina – Frosinone", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.25, status: "won", score: "0-3" },
    { sport: "Football", eventName: "Borussia Dortmund – Hamburger SV", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Borussia Dortmund +1,5 but", odds: 1.40, status: "won", score: "2-0" },
    { sport: "Football", eventName: "Liverpool FC – Nottingham Forest", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Liverpool FC +1,5 but", odds: 1.47, status: "won", score: "2-2" },
    { sport: "Football", eventName: "1. FC Köln – TSG 1899 Hoffenheim", marketType: "Cartons équipe", direction: "Plus de", line: 0.5, selectionLabel: "1. FC Köln +0,5 point de carte", odds: 1.20, status: "lost", score: "3-2 · Köln 0 carton", referee: "Florian Badstübner · 3,40 cartons/match", rationale: "✕ Perdu : Cologne n’a reçu aucun carton\n• Erreur d’analyse : la moyenne de l’arbitre a été surpondérée alors que le pari dépendait uniquement des cartons de Cologne\n• Leçon : croiser arbitre, profil disciplinaire de l’équipe et scénario probable ; une cote de 1,20 ne compense pas une lecture incomplète" },
  ] },
  { externalId: "capture-2026-08-30-a", ticketDate: "2026-08-30", title: "Combiné offensif du 30/08", status: "won", totalOdds: 2.42, source: "capture", selections: [
    { sport: "Football", eventName: "FC Utrecht – PSV Eindhoven", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "PSV Eindhoven +1,5 but", odds: 1.30, status: "won", score: "1-6" },
    { sport: "Football", eventName: "SC Telstar – AFC Ajax", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AFC Ajax +1,5 but", odds: 1.33, status: "won", score: "0-4" },
    { sport: "Football", eventName: "Manchester United – Ipswich Town", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Manchester United +1,5 but", odds: 1.40, status: "won", score: "5-2" },
  ] },
  { externalId: "capture-2026-08-30-b", ticketDate: "2026-08-30", title: "Combiné mixte du 30/08", status: "lost", totalOdds: 2.63, source: "capture", selections: [
    { sport: "Football", league: "Ligue 1", eventName: "AS Monaco – Olympique Marseille", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.21, status: "won", score: "2-0" },
    { sport: "Football", league: "Liga Portugal", eventName: "FC Famalicão – Gil Vicente FC", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.44, status: "lost", score: "0-0", rationale: "✕ Perdu : le match s’est terminé 0-0\n• Erreur d’analyse : la ligne basse de +1,5 a été considérée comme suffisamment sûre sans preuve offensive assez forte des deux équipes\n• Leçon : ne pas jouer un over uniquement parce que le seuil paraît accessible ; exiger des occasions et une dynamique de buts concordantes" },
    { sport: "Football", eventName: "SS Lazio – Genoa CFC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "SS Lazio +0,5 but", odds: 1.36, status: "won", score: "1-0" },
    { sport: "Football", eventName: "Cagliari Calcio – Inter Milan", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Inter Milan +0,5 but", odds: 1.11, status: "won", score: "0-1" },
  ] },
  { externalId: "200014020893", ticketDate: "2026-08-31", ticketTime: "13:07", title: "Combiné du 31/08", status: "won", totalOdds: 2.11, source: "capture", selections: [
    { sport: "Football", eventName: "Atalanta – Bologna FC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Atalanta +0,5 but", odds: 1.21, status: "won", score: "1-0", confidence: 8, valueScore: 6 },
    { sport: "Football", eventName: "SL Benfica – GD Estoril Praia", marketType: "Bet Builder", selectionLabel: "Benfica +1,5 but & match -6,5 buts", odds: 1.29, status: "won", score: "2-1", confidence: 9, valueScore: 5, builderComponents: [
      { marketType: "Buts équipe", selectionLabel: "SL Benfica +1,5 but", direction: "Plus de", line: 1.5 },
      { marketType: "Buts match", selectionLabel: "Moins de 6,5 buts", direction: "Moins de", line: 6.5 },
    ] },
    { sport: "Football", league: "Superliga", eventName: "FC Copenhagen – Sonderjyske", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC Copenhagen +1,5 but", odds: 1.35, status: "won", score: "3-1", confidence: 8, valueScore: 7 },
  ] },
  { externalId: "20001414051", ticketDate: "2026-09-01", ticketTime: "11:50", title: "Combiné football & volley du 01/09", status: "won", totalOdds: 2.63, source: "capture", sport: "Multi-sports", selections: [
    { sport: "Football", eventName: "Al-Hilal SFC – Al-Ahli SFC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Hilal SFC +1,5 but", odds: 1.47, status: "won", score: "3-0" },
    { sport: "Football", league: "Super League", eventName: "FC Zurich – BSC Young Boys", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "BSC Young Boys +1,5 but", odds: 1.40, status: "won", score: "2-4" },
    { sport: "Volley", eventName: "Belgique (F) – Allemagne (F)", marketType: "Handicap sets", direction: "Plus de", line: 1.5, selectionLabel: "Allemagne (F) +1,5 set", odds: 1.28, status: "won", score: "2-3" },
  ] },
  { externalId: "current-2026-09-02", ticketDate: "2026-09-02", title: "Combiné en cours", status: "lost", totalOdds: 3.05, source: "capture", selections: [
    { sport: "Football", league: "Coppa Italia", eventName: "US Sassuolo Calcio – Frosinone", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "US Sassuolo Calcio +1,5 but", odds: 1.78, status: "lost", score: "1-1", rationale: "✕ Perdu : Sassuolo n’a inscrit qu’un but (objectif : 2+)\n• Erreur d’analyse : la cote élevée signalait déjà une vraie incertitude sur la capacité de Sassuolo à marquer deux fois\n• Leçon : pour une équipe irrégulière, préférer +0,5 but ou écarter le match plutôt que forcer un objectif de 2+" },
    { sport: "Football", league: "Super League", eventName: "Grasshoppers – FC St. Gallen", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC St. Gallen +1,5 but", odds: 1.53, status: "lost", score: "2-0", rationale: "✕ Perdu : Saint-Gall n’a pas marqué (objectif : 2+)\n• Erreur d’analyse : demander deux buts à l’équipe visiteuse concentrait tout le risque sur son efficacité offensive hors de ses bases\n• Leçon : vérifier séparément la production à l’extérieur ; sans avantage net, choisir une ligne plus basse ou ne pas jouer" },
    { sport: "Football", league: "Premiership", eventName: "Falkirk – Rangers FC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Rangers FC +0,5 but", odds: 1.12, status: "won", score: "1-2", rationale: "✓ Réussi : les Rangers ont inscrit 2 buts et remporté la rencontre" },
  ] },
];

const septemberHistoryImport: TicketInput[] = [
  { externalId: "daily-2026-09-03", ticketDate: "2026-09-03", title: "Double du 03/09", status: "lost", totalOdds: 2.13, source: "capture", note: "Importé depuis 20260903.PNG", selections: [
    { sport: "Football", eventName: "RSC Anderlecht – KV Kortrijk", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "RSC Anderlecht +1,5 but", odds: 1.47, status: "lost", score: "1-0", rationale: "✕ Perdu : Anderlecht a gagné 1-0 mais n’a inscrit qu’un but\n• Erreur d’analyse : la supériorité attendue a été confondue avec une garantie de volume offensif\n• Leçon : une victoire probable ne justifie pas automatiquement 2+ buts ; comparer le marché victoire/double chance au marché buts équipe" },
    { sport: "Football", league: "Saudi Pro League", eventName: "Al-Diriyah – Al-Qadsiah FC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Qadsiah FC +1,5 but", odds: 1.45, status: "won", score: "0-2" },
  ] },
  { externalId: "daily-2026-09-04", ticketDate: "2026-09-04", title: "Double du 04/09", status: "lost", totalOdds: 2.06, source: "capture", note: "Importé depuis 20260904.PNG", selections: [
    { sport: "Football", league: "Süper Lig", eventName: "Başakşehir – Galatasaray", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Galatasaray +1,5 but", odds: 1.47, status: "won", score: "2-3", rationale: "✓ Réussi : Galatasaray a inscrit 3 buts à Başakşehir (objectif : 2+)" },
    { sport: "Football", eventName: "Ipswich Town – Liverpool FC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Liverpool FC +1,5 but", odds: 1.40, status: "won", score: "0-2" },
  ] },
  { externalId: "daily-2026-09-05", ticketDate: "2026-09-05", title: "Ticket série J2", status: "won", totalOdds: 2.24, source: "capture", note: "Benfica 2+ / Leeds 2+ cartons / Volos 2+ cartons · importé depuis 20260905.PNG", selections: [
    { sport: "Football", eventName: "Marítimo – SL Benfica", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "SL Benfica +1,5 but", odds: 1.31, status: "won", score: "0-3", rationale: "✓ Réussi : Benfica a inscrit 3 buts (objectif : 2+)\n• Supériorité offensive confirmée" },
    { sport: "Football", eventName: "Brighton – Leeds United", marketType: "Cartons équipe", direction: "Plus de", line: 1.5, selectionLabel: "Leeds United +1,5 carton", odds: 1.38, status: "won", score: "1-1 · Leeds 3 cartons", referee: "Stuart Attwell", rationale: "✓ Réussi : Leeds a reçu 3 cartons (objectif : 2+)\n• Match engagé, scénario disciplinaire confirmé" },
    { sport: "Football", eventName: "Volos NFC – Olympiacos", marketType: "Cartons équipe", direction: "Plus de", line: 1.5, selectionLabel: "Volos NFC +1,5 carton", odds: 1.24, status: "won", score: "1-1 · Volos 6 cartons", referee: "Athanassios Tzilos", rationale: "✓ Réussi : Volos a reçu 6 cartons (objectif : 2+)\n• Marge très confortable sur la ligne" },
  ] },
  { externalId: "daily-2026-09-06", ticketDate: "2026-09-06", title: "Ticket série J3", status: "won", totalOdds: 2.29, source: "capture", note: "Importé depuis 20260906.PNG", selections: [
    { sport: "Football", eventName: "SC Heerenveen – AZ Alkmaar", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AZ Alkmaar +1,5 but", odds: 1.53, status: "won", score: "2-3", rationale: "✓ Réussi : AZ Alkmaar a inscrit 3 buts (objectif : 2+)\n• Pari validé malgré un match disputé" },
    { sport: "Football", eventName: "Valence CF – FC Barcelona", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC Barcelona +1,5 but", odds: 1.27, status: "won", score: "0-5", rationale: "✓ Réussi : Barcelone a inscrit 5 buts (objectif : 2+)\n• Supériorité offensive nettement confirmée" },
    { sport: "Football", eventName: "RSC Anderlecht – KRC Genk", marketType: "Cartons match", direction: "Plus de", line: 2.5, selectionLabel: "Plus de 2,5 cartons", odds: 1.18, status: "won", score: "0-0", referee: "Jan Boterberg", rationale: "✓ Réussi : le 3e carton est arrivé à la 88e minute\n• Pari validé tardivement : marge de sécurité faible" },
  ] },
  { externalId: "daily-2026-09-07", ticketDate: "2026-09-07", title: "Ticket série J4", status: "lost", totalOdds: 2.05, source: "capture", note: "Importé depuis 20260907.PNG", selections: [
    { sport: "Football", eventName: "Al-Hilal SFC – NEOM SC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Hilal SFC +1,5 but", odds: 1.23, status: "lost", score: "0-2", rationale: "✕ Perdu : Al-Hilal n’a pas marqué et s’est incliné 0-2\n• Erreur d’analyse : le statut de favori et la réputation offensive ont pris trop de poids face au risque réel du match\n• Leçon : une très petite cote sur 2+ buts n’est pas une sécurité ; contrôler forme, composition et adversaire avant de retenir le nom de l’équipe" },
    { sport: "Football", eventName: "Estoril Praia – FC Arouca", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "FC Arouca +0,5 but", odds: 1.32, status: "lost", score: "0-0", rationale: "✕ Perdu : Arouca n’a pas marqué dans un match terminé 0-0\n• Erreur d’analyse : la ligne de 1+ but paraissait prudente, mais dépendait entièrement d’une équipe visiteuse sans garantie offensive suffisante\n• Leçon : une ligne basse reste mauvaise si la probabilité réelle ne crée pas de value ; mieux vaut écarter le match" },
    { sport: "Football", eventName: "Udinese – Lazio", marketType: "Cartons match", direction: "Plus de", line: 3.5, selectionLabel: "Plus de 3,5 cartons", odds: 1.26, status: "won", score: "1-2 · 6 cartons", referee: "Paride Tremolada · 5,01 cartons/match", rationale: "✓ Réussi : 6 cartons dans le match (objectif : 4+)" },
  ] },
];

const recentHistoryImport: TicketInput[] = [
  { externalId: "daily-2026-09-08", ticketDate: "2026-09-08", title: "Combiné F1", status: "won", totalOdds: 2.14, source: "capture", note: "Importé depuis 20260908 F1.PNG", selections: [
    { sport: "Football", league: "Saudi Pro League", eventName: "Al-Ittihad FC – Al-Fayha", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Ittihad +1,5 but", odds: 1.36, status: "won", score: "2-1", rationale: "✓ Réussi : Al-Ittihad a inscrit 2 buts contre Al-Fayha (objectif : 2+)" },
    { sport: "Football", league: "Ligue des champions", eventName: "Borussia Dortmund – Villarreal", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Borussia Dortmund +1,5 but", odds: 1.57, status: "won", score: "3-2", rationale: "✓ Réussi : Dortmund a inscrit 3 buts contre Villarreal (objectif : 2+)" },
  ] },
  { externalId: "daily-2026-09-09", ticketDate: "2026-09-09", title: "Combiné F2", status: "won", totalOdds: 2.59, source: "capture", note: "Le visuel indique A2, renommé F2 selon la chronologie de la série · importé depuis 20260909 F2.PNG", selections: [
    { sport: "Football", eventName: "FC Barcelona", marketType: "Buts équipe", direction: "Plus de", line: 2.5, selectionLabel: "FC Barcelona +2,5 buts", odds: 1.29, status: "won", score: "5 buts", rationale: "✓ Réussi : Barcelone a inscrit 5 buts (objectif : 3+)" },
    { sport: "Football", eventName: "Paris Saint-Germain", marketType: "Buts équipe", direction: "Plus de", line: 2.5, selectionLabel: "PSG +2,5 buts", odds: 1.24, status: "won", score: "3 buts", rationale: "✓ Réussi : le PSG a atteint exactement les 3 buts requis" },
    { sport: "Football", eventName: "Liverpool FC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Liverpool FC +1,5 but", odds: 1.62, status: "won", score: "2 buts", rationale: "✓ Réussi : Liverpool a atteint exactement les 2 buts requis" },
  ] },
  { externalId: "daily-2026-09-10", ticketDate: "2026-09-10", title: "Combiné F3", status: "won", totalOdds: 2.40, source: "capture", sport: "Multi-sports", note: "Importé depuis 20260910 F3.PNG", selections: [
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Pologne", marketType: "Score exact en sets", selectionLabel: "Pologne gagne 3-0", odds: 1.42, status: "won", score: "3-0", rationale: "✓ Réussi : victoire de la Pologne en trois sets" },
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Italie", marketType: "Score exact en sets", selectionLabel: "Italie gagne 3-0", odds: 1.33, status: "won", score: "3-0", rationale: "✓ Réussi : victoire de l’Italie en trois sets" },
    { sport: "Football", eventName: "FC Bayern München", marketType: "Buts équipe", direction: "Plus de", line: 2.5, selectionLabel: "Bayern +2,5 buts", odds: 1.27, status: "won", score: "5 buts", rationale: "✓ Réussi : le Bayern a largement dépassé l’objectif avec 5 buts" },
  ] },
  { externalId: "daily-2026-09-11", ticketDate: "2026-09-11", title: "Combiné F4", status: "lost", totalOdds: 2.02, source: "capture", note: "Importé depuis 20260911 F4.PNG", selections: [
    { sport: "Football", league: "Süper Lig", eventName: "Beşiktaş – Erzurumspor", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Beşiktaş +1,5 but", odds: 1.33, status: "won", score: "3-0", rationale: "✓ Réussi : Beşiktaş a inscrit 3 buts contre Erzurumspor (objectif : 2+)" },
    { sport: "Football", league: "Saudi Pro League", eventName: "Al-Ahli – Al-Hazem", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Ahli +1,5 but", odds: 1.31, status: "won", score: "3-1", rationale: "✓ Réussi : Al-Ahli a inscrit 3 buts contre Al-Hazem (objectif : 2+)" },
    { sport: "Football", league: "Eredivisie", eventName: "AZ Alkmaar – Willem II", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "AZ Alkmaar +1,5 but", odds: 1.16, status: "lost", score: "1-1", rationale: "✕ Perdu : AZ Alkmaar n’a inscrit qu’un but contre Willem II (objectif : 2+)\n• Erreur d’analyse : la cote de 1,16 a été assimilée à de la sécurité alors que le pari exigeait toujours deux buts\n• Leçon : éliminer les petites cotes sans marge statistique ; elles augmentent peu le combiné mais peuvent le faire perdre entièrement" },
  ] },
  { externalId: "daily-2026-09-12", ticketDate: "2026-09-12", title: "Combiné G1", status: "lost", totalOdds: 2.19, source: "capture", note: "Importé depuis 20260912 G1.PNG · troisième sélection complétée manuellement", selections: [
    { sport: "Football", league: "Bundesliga", eventName: "Borussia Dortmund – SC Paderborn", marketType: "Buts équipe", direction: "Moins de", line: 3.5, selectionLabel: "Borussia Dortmund -3,5 buts", odds: 1.39, status: "won", score: "3-0", rationale: "✓ Réussi : Dortmund a inscrit 3 buts contre Paderborn et est resté sous 3,5 buts d’équipe" },
    { sport: "Football", league: "Saudi Pro League", eventName: "Al-Khaleej – Al-Nassr", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Nassr +1,5 but", odds: 1.26, status: "lost", score: "1-1", rationale: "✕ Perdu : Al-Nassr n’a inscrit qu’un but contre Al-Khaleej (objectif : 2+)\n• Erreur d’analyse : le potentiel offensif et le nom de l’équipe ont été surévalués par rapport à la marge réelle offerte par la cote\n• Leçon : ne pas ajouter un favori à faible cote pour atteindre la cote totale ; le 2+ buts doit rester une value autonome" },
    { sport: "Football", league: "La Liga", eventName: "Real Madrid – Rayo Vallecano", marketType: "Buts équipe", direction: "Moins de", line: 4.5, selectionLabel: "Real Madrid moins de 4,5 buts d’équipe", odds: 1.25, status: "won", score: "4-1", rationale: "✓ Réussi : le Real Madrid a inscrit 4 buts contre le Rayo Vallecano et est resté juste sous 4,5 buts d’équipe" },
  ] },
  { externalId: "daily-2026-09-13", ticketDate: "2026-09-13", title: "Combiné H1", status: "won", totalOdds: 2.33, source: "capture", sport: "Multi-sports", note: "Importé depuis 20260913 H1.PNG", selections: [
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Slovénie – Suède", marketType: "Handicap sets", direction: "Pour", line: -1.5, selectionLabel: "Slovénie -1,5 set", odds: 1.28, status: "won", score: "3-0", rationale: "✓ Réussi : la Slovénie a battu la Suède 3-0 et couvert le handicap" },
    { sport: "Football", eventName: "SV Elversberg – FC Bayern München", marketType: "Buts équipe", direction: "Moins de", line: 4.5, selectionLabel: "Bayern moins de 4,5 buts équipe", odds: 1.40, status: "won", score: "1-2", rationale: "✓ Réussi : le Bayern a inscrit 2 buts lors de sa victoire 2-1 et est resté sous 4,5 buts d’équipe" },
    { sport: "Football", eventName: "PSV Eindhoven – Sparta Rotterdam", marketType: "Buts équipe", direction: "Moins de", line: 4.5, selectionLabel: "PSV moins de 4,5 buts équipe", odds: 1.30, status: "won", score: "4-1", rationale: "✓ Réussi : le PSV a inscrit 4 buts et est resté juste sous la limite de 4,5 buts d’équipe" },
  ] },
  { externalId: "daily-2026-09-14", ticketDate: "2026-09-14", title: "Combiné H2", status: "lost", totalOdds: 2.26, source: "capture", sport: "Multi-sports", note: "Importé depuis 20260914 H2.PNG · seule la sélection Belgique est gagnante", selections: [
    { sport: "Football", eventName: "Torino FC – AS Roma", marketType: "Cartons équipe", direction: "Plus de", line: 2.5, selectionLabel: "AS Roma +2,5 cartons", odds: 1.28, status: "lost", score: "0-2 · AS Roma 2 cartons", referee: "Fabio Maresca · 5,02 cartons/match", rationale: "✕ Perdu : l’AS Roma n’a reçu que 2 cartons alors qu’il en fallait au moins 3\n• Erreur d’analyse : la moyenne élevée de Fabio Maresca a été surpondérée ; le faible volume de jaunes observé chez Torino en début de saison réduisait le potentiel disciplinaire de l’affiche\n• Leçon : pour un marché cartons équipe, l’arbitre ne suffit pas ; intégrer les moyennes récentes des deux clubs et éviter une ligne +2,5 sans tendance d’équipe solide" },
    { sport: "Football", eventName: "Inter Milan – Udinese Calcio", marketType: "Buts équipe", direction: "Moins de", line: 3.5, selectionLabel: "Inter Milan moins de 3,5 buts d’équipe", odds: 1.36, status: "lost", score: "5-3", rationale: "✕ Perdu : l’Inter a inscrit 5 buts (maximum attendu : 3)\n• Erreur d’analyse : l’under plafonnait une attaque capable d’accélérer fortement et le scénario ouvert du match n’était pas suffisamment couvert\n• Leçon : éviter les unders sur une équipe offensive dominante sans signaux convergents de rythme bas ; ce marché offre peu de recours si le match s’ouvre tôt" },
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Estonie – Belgique", marketType: "Handicap sets", direction: "Pour", line: -1.5, selectionLabel: "Belgique -1,5 set", odds: 1.30, status: "won", score: "1-3", rationale: "✓ Réussi : la Belgique s’est imposée 3-1 et a couvert le handicap de -1,5 set" },
  ] },
  { externalId: "daily-2026-09-15", ticketDate: "2026-09-15", title: "Combiné I1", status: "won", totalOdds: 2.58, source: "capture", note: "Importé depuis 20260915 I1.PNG · deux sélections gagnantes", selections: [
    { sport: "Football", eventName: "Elche CF – Real Madrid", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Elche CF +0,5 but", odds: 1.67, status: "won", score: "2-3", rationale: "✓ Réussi : Elche a inscrit 2 buts (objectif : 1+)\n• La sélection a été validée malgré la défaite d’Elche" },
    { sport: "Football", eventName: "Middlesbrough FC – Millwall FC", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Millwall FC +0,5 but", odds: 1.55, status: "won", score: "2-2", rationale: "✓ Réussi : Millwall a inscrit 2 buts lors du match nul 2-2" },
  ] },
];

const latestDailyTickets: TicketInput[] = [
  { externalId: "daily-2026-09-30", ticketDate: "2026-09-30", title: "Combiné L3", status: "lost", totalOdds: 2.48, source: "capture", sport: "Multi-sports", note: "Lúcio 3 perdu · Lyon–Chelsea 0-0 · importé depuis 20260930 L3.PNG", selections: [
    { sport: "Football", league: "Football féminin international", eventName: "Olympique Lyonnais (F) – Chelsea LFC", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Olympique Lyonnais (F) +1,5 but", odds: 1.47, status: "lost", score: "0-0", rationale: "✕ L3 — Lyon F O1,5 perdu : Lyon–Chelsea 0-0\n• Erreur : nous avons beaucoup valorisé la forme offensive de Lyon et son historique de buts, sans démontrer la probabilité que cette attaque marque deux fois contre Chelsea, une défense d’élite\n• Prix : la cote 1,47 implique environ 68 % de réussite ; avec notre marge de sécurité de 5 points, l’estimation indépendante A devait atteindre environ 73 % ou plus, ce qui n’était pas établi\n• Defensive Opposition Gate obligatoire : contrôler la production offensive récente (xG, tirs cadrés, grosses occasions), la qualité défensive adverse (xGA, tirs cadrés concédés, clean sheets et niveau des adversaires), la fréquence réelle de O1,5 contre des équipes comparables et le game state probable\n• Règle : contre une défense d’élite, appliquer une pénalité à A ; si A n’est plus supérieur ou égal au marché B dévigé plus notre marge, décision NO BET\n• Comparaison : Bayern contre Benfica et Lyon contre Chelsea ne devaient pas être traités comme deux O1,5 équivalents simplement parce que les deux attaques étaient fortes\n• Leçon : forme offensive ≠ probabilité de 2+ buts. Contre une défense élite, exiger une preuve statistique renforcée et un edge supérieur\n• Discipline de série : viser une 5e victoire ne doit jamais abaisser le seuil de validation ; le ticket n°5 passe exactement les mêmes gates que le n°1" },
    { sport: "Football", league: "Football féminin international", eventName: "SL Benfica (F) – FC Bayern München (F)", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.35, status: "won", score: "0-3", rationale: "✓ Réussi : le Bayern s’est imposé 3-0, soit 3 buts dans le match et le seuil de +1,5 validé" },
    { sport: "Volleyball", league: "Championnat de Pologne", eventName: "Anioły Toruń – KPS Płock", marketType: "Vainqueur du match", selectionLabel: "Anioły Toruń gagne", odds: 1.25, status: "won", score: "3-0", rationale: "✓ Réussi : Anioły Toruń s’est imposé 3-0" },
  ] },
  { externalId: "daily-2026-09-16", ticketDate: "2026-09-16", title: "Combiné I2", status: "lost", totalOdds: 2.59, source: "capture", sport: "Multi-sports", note: "Importé depuis 20260916.PNG · deux sélections perdues", selections: [
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Pologne – Bulgarie", marketType: "Handicap sets", direction: "Pour", line: -1.5, selectionLabel: "Pologne -1,5 set", odds: 1.65, status: "lost", score: "2-3", rationale: "✕ Perdu : la Pologne s’est inclinée 2-3 et n’a pas couvert le handicap de -1,5 set\n• Erreur d’analyse : le match se jouait à Sofia, en Bulgarie ; l’avantage du terrain et la pression du public bulgare n’ont pas été suffisamment pondérés\n• Conséquence : le risque d’un match serré en cinq sets était plus élevé que prévu ; un handicap Pologne -1,5 était trop agressif dans ce contexte" },
    { sport: "Football", league: "Europa League", eventName: "AC Milan – SL Benfica", marketType: "Les deux équipes marquent", selectionLabel: "Oui — les deux équipes marquent", odds: 1.57, status: "lost", score: "0-2", rationale: "✕ Perdu : Benfica s’est imposé 2-0 et l’AC Milan n’a pas marqué\n• Erreur d’analyse : le BTTS exigeait deux validations indépendantes, mais la capacité du Milan à marquer face à Benfica n’était pas assez sécurisée dans ce contexte européen\n• Leçon : ne retenir le BTTS que si les deux attaques et les deux défenses donnent des signaux concordants ; sinon privilégier le côté d’équipe présentant la meilleure value" },
  ] },
  { externalId: "daily-2026-09-17", ticketDate: "2026-09-17", title: "Combiné J1", status: "won", totalOdds: 2.27, source: "capture", sport: "Multi-sports", note: "Combiné J1 gagnant · résultats vérifiés le 18/09/2026", selections: [
    { sport: "Football", league: "Europa League", eventName: "Juventus FC – NEC Nijmegen", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Juventus FC +1,5 but", odds: 1.24, status: "won", score: "5-0", rationale: "✓ Réussi : la Juventus a inscrit 5 buts (objectif : 2+)" },
    { sport: "Volleyball", league: "Championnat d’Europe", eventName: "Slovaquie – Grèce", marketType: "Handicap sets", direction: "Pour", line: -1.5, selectionLabel: "Grèce -1,5 set", odds: 1.45, status: "won", score: "1-3", rationale: "✓ Réussi : la Grèce s’est imposée 3-1 et a couvert le handicap de -1,5 set" },
    { sport: "Football", league: "La Liga", eventName: "Real Betis Balompié – Getafe CF", marketType: "Cartons match", direction: "Plus de", line: 3.5, selectionLabel: "Plus de 3,5 cartons", odds: 1.26, status: "won", score: "1-0 · 7 cartons", referee: "José María Sánchez Martínez · 5,33 cartons/match", rationale: "✓ Réussi : 7 cartons dans le match (objectif : 4+)" },
  ] },
  { externalId: "daily-2026-09-18", ticketDate: "2026-09-18", title: "Combiné J2", status: "pending", totalOdds: 2.20, source: "capture", note: "Combiné du jour · importé depuis 20260918 J2(1).PNG", selections: [
    { sport: "Football", league: "Premier League", eventName: "Brentford FC – Chelsea FC", marketType: "Buts match", direction: "Plus de", line: 2.5, selectionLabel: "Plus de 2,5 buts", odds: 1.47, status: "pending", rationale: "• En attente : le match doit produire au moins 3 buts" },
    { sport: "Football", league: "2. Bundesliga", eventName: "SpVgg Greuther Fürth – 1. FC Magdeburg", marketType: "Buts match", direction: "Plus de", line: 2.5, selectionLabel: "Plus de 2,5 buts", odds: 1.50, status: "pending", rationale: "• En attente : le match doit produire au moins 3 buts" },
  ] },
  { externalId: "daily-2026-09-19", ticketDate: "2026-09-19", title: "Combiné K1", status: "won", totalOdds: 2.18, source: "capture", note: "Kaká 1 gagnant · deux sélections validées", selections: [
    { sport: "Football", league: "Scottish Championship", eventName: "St Johnstone – Falkirk", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.32, status: "won", score: "1-1", rationale: "✓ Réussi : le match s’est terminé 1-1, soit 2 buts et le seuil de +1,5 validé" },
    { sport: "Football", league: "Championship", eventName: "Stoke City – Sheffield United", marketType: "Cartons match", direction: "Plus de", line: 3.5, selectionLabel: "Plus de 3,5 cartons", odds: 1.65, status: "won", score: "8 cartons", referee: "Tim Robinson · 4,80 cartes/match", rationale: "✓ Réussi : 8 cartons dans le match, soit le double du minimum nécessaire\n• Tim Robinson était bien désigné avec une moyenne de 4,8 cartes par match\n• Les profils disciplinaires de Stoke et Sheffield United confirmaient la sélection" },
  ] },
];

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function currentUser() {
  return await getUser();
}
async function insertTicket(owner: string, input: TicketInput) {
  const total = input.totalOdds ?? Number(input.selections.reduce((a, s) => a * Number(s.odds), 1).toFixed(2));
  const row = await env.DB.prepare(
    `INSERT INTO tickets (owner_email, external_id, ticket_date, ticket_time, title, sport, status, total_odds, stake, source, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_email, external_id) DO NOTHING RETURNING id`
  ).bind(owner, input.externalId ?? null, input.ticketDate, input.ticketTime ?? null, input.title, input.sport ?? "Football", input.status ?? "pending", total, input.stake ?? null, input.source ?? "manual", input.note ?? null, new Date().toISOString()).first<{ id: number }>();
  if (!row?.id) return null;
  const statements = input.selections.map(normaliseLegLabels).map((s, index) => env.DB.prepare(
    `INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, referee, confidence, value_score, rationale, builder_components)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(row.id, index, s.sport, s.league ?? null, s.eventName, s.marketType, s.direction ?? null, s.line ?? null, s.selectionLabel, s.odds, s.status ?? "pending", s.score ?? null, s.referee ?? null, s.confidence ?? null, s.valueScore ?? null, s.rationale ?? null, s.builderComponents ? JSON.stringify(s.builderComponents) : null));
  if (statements.length) await env.DB.batch(statements);
  return row.id;
}
async function seed(owner: string) {
  const existing = await env.DB.prepare("SELECT COUNT(*) AS count FROM tickets WHERE owner_email = ?").bind(owner).first<{ count: number }>();
  if (Number(existing?.count ?? 0) > 0) return;
  for (const ticket of seedTickets) await insertTicket(owner, ticket);
}
async function importSeptemberHistory(owner: string) {
  const importKey = "history-2026-09-02-duplicate-cleanup-v2";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  await env.DB.prepare(
    "DELETE FROM tickets WHERE owner_email = ? AND external_id = ?"
  ).bind(owner, "daily-2026-09-02").run();
  for (const ticket of septemberHistoryImport) await insertTicket(owner, ticket);
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at)
     VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function enrichSeptemberHistory(owner: string) {
  const importKey = "history-analysis-and-referees-v3";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  const updates = [
    ["capture-2026-08-29", "1. FC Köln +0,5 point de carte", "1. FC Köln – TSG 1899 Hoffenheim", "Cartons équipe", "1. FC Köln +0,5 point de carte", "3-2 · Köln 0 carton", "✕ Perdu : Cologne n’a reçu aucun carton"],
    ["daily-2026-09-05", "SL Benfica +1,5 but", "won", "0-3", null, "✓ Réussi : Benfica a inscrit 3 buts (objectif : 2+)\n• Supériorité offensive confirmée"],
    ["daily-2026-09-05", "Leeds United +1,5 carton", "won", "1-1", "Stuart Attwell", "✓ Réussi : Leeds a reçu 3 cartons (objectif : 2+)\n• Match engagé, scénario disciplinaire confirmé"],
    ["daily-2026-09-05", "Volos NFC +1,5 carton", "won", "1-1", "Athanassios Tzilos", "✓ Réussi : Volos a reçu 6 cartons (objectif : 2+)\n• Marge très confortable sur la ligne"],
    ["daily-2026-09-06", "AZ Alkmaar +1,5 but", "won", "2-3", null, "✓ Réussi : AZ Alkmaar a inscrit 3 buts (objectif : 2+)\n• Pari validé malgré un match disputé"],
    ["daily-2026-09-06", "FC Barcelona +1,5 but", "won", "0-5", null, "✓ Réussi : Barcelone a inscrit 5 buts (objectif : 2+)\n• Supériorité offensive nettement confirmée"],
    ["daily-2026-09-06", "Plus de 2,5 cartons", "won", "0-0", "Jan Boterberg", "✓ Réussi : le 3e carton est arrivé à la 88e minute\n• Pari validé tardivement : marge de sécurité faible"],
    ["daily-2026-09-07", "Al-Hilal SFC +1,5 but", "pending", null, null, "• En attente : analyse pré-match favorable aux 2+ buts d’Al-Hilal"],
    ["daily-2026-09-07", "FC Arouca +0,5 but", "pending", null, null, "• En attente : une réalisation d’Arouca est nécessaire"],
    ["daily-2026-09-07", "Plus de 3,5 cartons", "pending", null, "Paride Tremolada", "• En attente : objectif de 4 cartons ou plus\n• Tendance disciplinaire de l’affiche favorable"],
  ] as const;
  for (const [externalId, label, status, score, referee, rationale] of updates) {
    await env.DB.prepare(
      `UPDATE selections SET status = ?, score = COALESCE(?, score), referee = ?, rationale = ?
       WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?
       )`
    ).bind(status, score, referee, rationale, label, owner, externalId).run();
  }
  await env.DB.prepare(
    "UPDATE tickets SET status = 'won' WHERE owner_email = ? AND external_id = 'daily-2026-09-05'"
  ).bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function correctSeriesResults(owner: string) {
  const importKey = "series-results-and-naming-v4";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  await env.DB.prepare(
    `UPDATE selections SET status = 'won', score = '2-3', event_name = 'Galatasaray',
      rationale = '✓ Réussi : Galatasaray a inscrit au moins 2 buts\n• Objectif offensif confirmé'
     WHERE selection_label = 'Galatasaray +1,5 but' AND ticket_id = (
       SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-04'
     )`
  ).bind(owner).run();
  await env.DB.prepare(
    "UPDATE tickets SET status = 'won' WHERE owner_email = ? AND external_id = 'daily-2026-09-04'"
  ).bind(owner).run();

  const j4Updates = [
    ["Al-Hilal SFC +1,5 but", "lost", "✕ Perdu : Al-Hilal n’a pas marqué\n• L’avantage offensif attendu ne s’est pas concrétisé"],
    ["FC Arouca +0,5 but", "lost", "✕ Perdu : Arouca n’a pas marqué\n• Même une ligne basse à 1+ but reste dépendante de l’efficacité réelle"],
    ["Plus de 3,5 cartons", "won", "✓ Réussi : le seuil de 4 cartons a été atteint\n• La lecture disciplinaire était la seule sélection correcte du ticket"],
  ] as const;
  for (const [label, status, rationale] of j4Updates) {
    await env.DB.prepare(
      `UPDATE selections SET status = ?, rationale = ?
       WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-07'
       )`
    ).bind(status, rationale, label, owner).run();
  }
  await env.DB.prepare(
    "UPDATE tickets SET status = 'lost' WHERE owner_email = ? AND external_id = 'daily-2026-09-07'"
  ).bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function renameHistoricalSeries(owner: string) {
  const importKey = "historical-series-names-v5";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  const names = [
    ["capture-2026-08-28", "Combiné A1"], ["capture-2026-08-29", "Combiné A2"],
    ["capture-2026-08-30-a", "Combiné B1"], ["capture-2026-08-30-b", "Combiné B2"],
    ["200014020893", "Combiné C1"], ["20001414051", "Combiné C2"],
    ["current-2026-09-02", "Combiné C3"], ["daily-2026-09-03", "Combiné D1"],
    ["daily-2026-09-04", "Combiné E1"], ["daily-2026-09-05", "Combiné E2"],
    ["daily-2026-09-06", "Combiné E3"], ["daily-2026-09-07", "Combiné E4"],
  ] as const;
  for (const [externalId, title] of names) {
    await env.DB.prepare("UPDATE tickets SET title = ? WHERE owner_email = ? AND external_id = ?")
      .bind(title, owner, externalId).run();
  }
  await env.DB.prepare(
    `UPDATE selections SET status = 'lost', score = '1-1',
      rationale = '✕ Perdu : Sassuolo n’a inscrit qu’un but (objectif : 2+)\n• La production offensive attendue ne s’est pas concrétisée'
     WHERE selection_label = 'US Sassuolo Calcio +1,5 but' AND ticket_id = (
       SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'current-2026-09-02'
     )`
  ).bind(owner).run();
  await env.DB.prepare("UPDATE tickets SET status = 'lost' WHERE owner_email = ? AND external_id = 'current-2026-09-02'").bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function importRecentHistory(owner: string) {
  const importKey = "history-2026-09-08-to-15-v10";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;
  for (const ticket of recentHistoryImport) await insertTicket(owner, ticket);
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function importLatestDailyTickets(owner: string) {
  const importKey = "daily-tickets-2026-09-16-to-17-v13";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;
  for (const ticket of latestDailyTickets) await insertTicket(owner, ticket);
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function importJ2AndNormalizeVolleyball(owner: string) {
  const importKey = "daily-ticket-2026-09-18-j2-and-volleyball-v20";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  const ticket = latestDailyTickets.find((item) => item.externalId === "daily-2026-09-18");
  if (ticket) await insertTicket(owner, ticket);
  await env.DB.prepare(`UPDATE selections SET sport = 'Volleyball' WHERE sport = 'Volley' AND ticket_id IN (SELECT id FROM tickets WHERE owner_email = ?)`)
    .bind(owner).run();
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`)
    .bind(owner, importKey, new Date().toISOString()).run();
}

async function settleJ2AndImportK1(owner: string) {
  const importKey = "settle-j2-and-import-k1-2026-09-19-v22";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(`UPDATE tickets SET status = 'lost', note = 'J2 clôturé : une sélection perdue et une gagnée' WHERE owner_email = ? AND external_id = 'daily-2026-09-18'`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET status = 'lost', score = '1-1', rationale = '✕ Perdu : seulement 2 buts dans le match (objectif : 3+)\n• La rencontre est restée sous la ligne malgré un but de chaque équipe' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-18') AND sort_order = 0`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET status = 'won', score = '3-0', rationale = '✓ Réussi : 3 buts dans le match, seuil de plus de 2,5 atteint' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-18') AND sort_order = 1`).bind(owner).run();
  const ticket = latestDailyTickets.find((item) => item.externalId === "daily-2026-09-19");
  if (ticket) await insertTicket(owner, ticket);
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function correctJ2ScoresAndK1Referee(owner: string) {
  const importKey = "correct-j2-scores-and-k1-referee-2026-09-19-v23";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(`UPDATE selections SET status = 'won', score = '3-0', rationale = '✓ Réussi : Brentford s’est imposé 3-0, soit 3 buts dans le match (objectif : 3+)' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-18') AND sort_order = 0`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET status = 'lost', score = '1-1', rationale = '✕ Perdu : seulement 2 buts dans le match (objectif : 3+)\n• Fürth–Magdeburg est resté bloqué à 1-1' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-18') AND sort_order = 1`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET referee = 'Tim Robinson · 4,80 cartes/match', rationale = '• Tim Robinson est désigné : CardStats relève 4,8 cartes par match\n• Une seconde base le situe également au-dessus de la moyenne avec 4,29 jaunes par match sur 2025/26–2026/27\n• Stoke affiche 2,1 cartes par match et Sheffield United 1,8, soit un cumul théorique de 3,9\n• Sélection intéressante uniquement si Betano maintient une cote offrant une value correcte' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-19') AND sort_order = 1`).bind(owner).run();
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function enrichJ2MethodologyLesson(owner: string) {
  const importKey = "enrich-j2-methodology-lesson-v24";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(`UPDATE selections SET rationale = '✕ Perdu : Fürth–Magdeburg est resté à 1-1 après avoir atteint ce score dès la 22e minute\n• Erreur : le moteur a surpondéré les anciens H2H prolifiques et le profil apparent de buts\n• Sous-pondéré : compositions, absences offensives, intention tactique, scénario de match, défense adverse et prix réel\n• Leçon : ne pas simplement descendre vers +1,5 ; rejeter même cette ligne si le contexte actuel et la cote ne créent pas de value\n• Les anciens H2H restent un indice secondaire, jamais le déclencheur principal' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-18') AND sort_order = 1`).bind(owner).run();
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function completeWinningK1(owner: string) {
  const importKey = "complete-winning-k1-2026-09-19-v25";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(`UPDATE tickets SET status = 'won', note = 'Kaká 1 gagnant · deux sélections validées' WHERE owner_email = ? AND external_id = 'daily-2026-09-19'`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET status = 'won', score = '1-1', rationale = '✓ Réussi : le match s’est terminé 1-1, soit 2 buts et le seuil de +1,5 validé' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-19') AND sort_order = 0`).bind(owner).run();
  await env.DB.prepare(`UPDATE selections SET status = 'won', score = '8 cartons', referee = 'Tim Robinson · 4,80 cartes/match', rationale = '✓ Réussi : 8 cartons dans le match, soit le double du minimum nécessaire\n• Tim Robinson était bien désigné avec une moyenne de 4,8 cartes par match\n• Les profils disciplinaires de Stoke et Sheffield United confirmaient la sélection' WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-19') AND sort_order = 1`).bind(owner).run();
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function correctVerifiedResults(owner: string) {
  const importKey = "verified-results-2026-08-28-to-09-17-v15";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  const updates = [
    ["current-2026-09-02", "US Sassuolo Calcio +1,5 but", "US Sassuolo Calcio – Frosinone", "Buts équipe", "US Sassuolo Calcio +1,5 but", "1-1", "✕ Perdu : Sassuolo n’a inscrit qu’un but (objectif : 2+)"],
    ["current-2026-09-02", "FC St. Gallen +1,5 but", "Grasshoppers – FC St. Gallen", "Buts équipe", "FC St. Gallen +1,5 but", "2-0", "✕ Perdu : Saint-Gall n’a pas marqué (objectif : 2+)"],
    ["current-2026-09-02", "Rangers FC +0,5 but", "Falkirk – Rangers FC", "Buts équipe", "Rangers FC +0,5 but", "1-2", "✓ Réussi : les Rangers ont inscrit 2 buts et remporté la rencontre"],
    ["daily-2026-09-07", "Al-Hilal SFC +1,5 but", "Al-Hilal SFC – NEOM SC", "Buts équipe", "Al-Hilal SFC +1,5 but", "0-2", "✕ Perdu : Al-Hilal n’a pas marqué (objectif : 2+)"],
    ["daily-2026-09-07", "FC Arouca +0,5 but", "Estoril Praia – FC Arouca", "Buts équipe", "FC Arouca +0,5 but", "0-0", "✕ Perdu : Arouca n’a pas marqué"],
    ["daily-2026-09-07", "Plus de 3,5 cartons", "Udinese – Lazio", "Cartons match", "Plus de 3,5 cartons", "1-2 · 6 cartons", "✓ Réussi : 6 cartons dans le match (objectif : 4+)"],
    ["daily-2026-09-05", "Leeds United +1,5 carton", "Brighton – Leeds United", "Cartons équipe", "Leeds United +1,5 carton", "1-1 · Leeds 3 cartons", "✓ Réussi : Leeds a reçu 3 cartons (objectif : 2+)\n• Match engagé, scénario disciplinaire confirmé"],
    ["daily-2026-09-05", "Volos NFC +1,5 carton", "Volos NFC – Olympiacos", "Cartons équipe", "Volos NFC +1,5 carton", "1-1 · Volos 6 cartons", "✓ Réussi : Volos a reçu 6 cartons (objectif : 2+)\n• Marge très confortable sur la ligne"],
    ["daily-2026-09-15", "Millwall FC +0,5 but", "Middlesbrough FC – Millwall FC", "Buts équipe", "Millwall FC +0,5 but", "2-2", "✓ Réussi : Millwall a inscrit 2 buts lors du match nul 2-2"],
    ["daily-2026-09-16", "Pologne -1,5 set", "Pologne – Bulgarie", "Handicap sets", "Pologne -1,5 set", "2-3", "✕ Perdu : la Pologne s’est inclinée 2-3 et n’a pas couvert le handicap de -1,5 set"],
    ["daily-2026-09-16", "Oui — les deux équipes marquent", "AC Milan – SL Benfica", "Les deux équipes marquent", "Oui — les deux équipes marquent", "0-2", "✕ Perdu : Benfica s’est imposé 2-0 et l’AC Milan n’a pas marqué"],
    ["daily-2026-09-13", "Slovénie -1,5 set", "Slovénie – Suède", "Handicap sets", "Slovénie -1,5 set", "3-0", "✓ Réussi : la Slovénie a battu la Suède 3-0 et couvert le handicap"],
    ["daily-2026-09-13", "Bayern moins de 4,5 buts équipe", "SV Elversberg – FC Bayern München", "Buts équipe", "Bayern moins de 4,5 buts équipe", "1-2", "✓ Réussi : le Bayern a inscrit 2 buts lors de sa victoire 2-1 et est resté sous 4,5 buts d’équipe"],
    ["daily-2026-09-13", "PSV moins de 4,5 buts équipe", "PSV Eindhoven – Sparta Rotterdam", "Buts équipe", "PSV moins de 4,5 buts équipe", "4-1", "✓ Réussi : le PSV a inscrit 4 buts et est resté juste sous la limite de 4,5 buts d’équipe"],
    ["daily-2026-09-14", "Plus de 2,5 cartons", "Torino FC – AS Roma", "Cartons équipe", "AS Roma +2,5 cartons", "0-2 · AS Roma 2 cartons", "✕ Perdu : l’AS Roma n’a reçu que 2 cartons alors qu’il en fallait au moins 3"],
  ] as const;
  for (const [externalId, oldLabel, eventName, marketType, newLabel, score, rationale] of updates) {
    await env.DB.prepare(
      `UPDATE selections SET event_name = ?, market_type = ?, selection_label = ?, score = ?, rationale = ?
       WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?
       )`
    ).bind(eventName, marketType, newLabel, score, rationale, oldLabel, owner, externalId).run();
  }
  await env.DB.prepare(
    `UPDATE selections SET status = CASE selection_label
       WHEN 'Rangers FC +0,5 but' THEN 'won'
       WHEN 'Plus de 3,5 cartons' THEN 'won'
       ELSE 'lost' END
     WHERE ticket_id IN (
       SELECT id FROM tickets WHERE owner_email = ? AND external_id IN ('current-2026-09-02', 'daily-2026-09-07')
     )`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE selections SET referee = 'Paride Tremolada · 5,01 cartons/match'
     WHERE selection_label = 'Plus de 3,5 cartons' AND ticket_id = (
       SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-07'
     )`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE selections SET referee = 'Florian Badstübner · 3,40 cartons/match'
     WHERE selection_label = '1. FC Köln +0,5 point de carte' AND ticket_id = (
       SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'capture-2026-08-29'
     )`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE tickets SET status = 'lost' WHERE owner_email = ?
     AND external_id IN ('current-2026-09-02', 'daily-2026-09-07')`
  ).bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function completeWinningJ1(owner: string) {
  const importKey = "complete-winning-j1-2026-09-17-v16";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  await env.DB.prepare(
    `UPDATE tickets SET status = 'won', total_odds = 2.27,
       note = 'Combiné J1 gagnant · résultats vérifiés le 18/09/2026'
     WHERE owner_email = ? AND external_id = 'daily-2026-09-17'`
  ).bind(owner).run();

  const updates = [
    ["Juventus FC +1,5 but", "Football", null, "Juventus FC – NEC Nijmegen", "Buts équipe", "Plus de", 1.5, "Juventus FC +1,5 but", 1.24, "5-0", null, "✓ Réussi : la Juventus a inscrit 5 buts (objectif : 2+)"],
    ["Grèce -1,5 set", "Volleyball", "Championnat d’Europe", "Slovaquie – Grèce", "Handicap sets", "Pour", -1.5, "Grèce -1,5 set", 1.45, "1-3", null, "✓ Réussi : la Grèce s’est imposée 3-1 et a couvert le handicap de -1,5 set"],
    ["Plus de 1,5 but", "Football", "La Liga", "Real Betis Balompié – Getafe CF", "Cartons match", "Plus de", 3.5, "Plus de 3,5 cartons", 1.26, "1-0 · 7 cartons", "José María Sánchez Martínez · 5,33 cartons/match", "✓ Réussi : 7 cartons dans le match (objectif : 4+)"],
  ] as const;
  for (const [oldLabel, sport, league, eventName, marketType, direction, line, newLabel, odds, score, referee, rationale] of updates) {
    await env.DB.prepare(
      `UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?,
         selection_label = ?, odds = ?, status = 'won', score = ?, referee = ?, rationale = ?
       WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-17'
       )`
    ).bind(sport, league, eventName, marketType, direction, line, newLabel, odds, score, referee, rationale, oldLabel, owner).run();
  }
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function refineEuropeanCompetitionsAndPolandAnalysis(owner: string) {
  const importKey = "europa-league-and-poland-analysis-v17";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  await env.DB.prepare(
    `UPDATE selections SET league = 'Europa League'
     WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-16')
       AND event_name = 'AC Milan – SL Benfica'`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE selections SET league = 'Europa League'
     WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-17')
       AND event_name = 'Juventus FC – NEC Nijmegen'`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE selections SET rationale =
       '✕ Perdu : la Pologne s’est inclinée 2-3 et n’a pas couvert le handicap de -1,5 set\n• Erreur d’analyse : le match se jouait à Sofia, en Bulgarie ; l’avantage du terrain et la pression du public bulgare n’ont pas été suffisamment pondérés\n• Conséquence : le risque d’un match serré en cinq sets était plus élevé que prévu ; un handicap Pologne -1,5 était trop agressif dans ce contexte'
     WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-16')
       AND selection_label = 'Pologne -1,5 set'`
  ).bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function deepenLostTicketLessons(owner: string) {
  const importKey = "deep-lost-ticket-lessons-v18";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  const lessons = [
    ["capture-2026-08-29", "1. FC Köln +0,5 point de carte", "✕ Perdu : Cologne n’a reçu aucun carton\n• Erreur d’analyse : la moyenne de l’arbitre a été surpondérée alors que le pari dépendait uniquement des cartons de Cologne\n• Leçon : croiser arbitre, profil disciplinaire de l’équipe et scénario probable ; une cote de 1,20 ne compense pas une lecture incomplète"],
    ["capture-2026-08-30-b", "Plus de 1,5 but", "✕ Perdu : le match s’est terminé 0-0\n• Erreur d’analyse : la ligne basse de +1,5 a été considérée comme suffisamment sûre sans preuve offensive assez forte des deux équipes\n• Leçon : ne pas jouer un over uniquement parce que le seuil paraît accessible ; exiger des occasions et une dynamique de buts concordantes"],
    ["current-2026-09-02", "US Sassuolo Calcio +1,5 but", "✕ Perdu : Sassuolo n’a inscrit qu’un but (objectif : 2+)\n• Erreur d’analyse : la cote élevée signalait déjà une vraie incertitude sur la capacité de Sassuolo à marquer deux fois\n• Leçon : pour une équipe irrégulière, préférer +0,5 but ou écarter le match plutôt que forcer un objectif de 2+"],
    ["current-2026-09-02", "FC St. Gallen +1,5 but", "✕ Perdu : Saint-Gall n’a pas marqué (objectif : 2+)\n• Erreur d’analyse : demander deux buts à l’équipe visiteuse concentrait tout le risque sur son efficacité offensive hors de ses bases\n• Leçon : vérifier séparément la production à l’extérieur ; sans avantage net, choisir une ligne plus basse ou ne pas jouer"],
    ["daily-2026-09-03", "RSC Anderlecht +1,5 but", "✕ Perdu : Anderlecht a gagné 1-0 mais n’a inscrit qu’un but\n• Erreur d’analyse : la supériorité attendue a été confondue avec une garantie de volume offensif\n• Leçon : une victoire probable ne justifie pas automatiquement 2+ buts ; comparer le marché victoire/double chance au marché buts équipe"],
    ["daily-2026-09-07", "Al-Hilal SFC +1,5 but", "✕ Perdu : Al-Hilal n’a pas marqué et s’est incliné 0-2\n• Erreur d’analyse : le statut de favori et la réputation offensive ont pris trop de poids face au risque réel du match\n• Leçon : une très petite cote sur 2+ buts n’est pas une sécurité ; contrôler forme, composition et adversaire avant de retenir le nom de l’équipe"],
    ["daily-2026-09-07", "FC Arouca +0,5 but", "✕ Perdu : Arouca n’a pas marqué dans un match terminé 0-0\n• Erreur d’analyse : la ligne de 1+ but paraissait prudente, mais dépendait entièrement d’une équipe visiteuse sans garantie offensive suffisante\n• Leçon : une ligne basse reste mauvaise si la probabilité réelle ne crée pas de value ; mieux vaut écarter le match"],
    ["daily-2026-09-11", "AZ Alkmaar +1,5 but", "✕ Perdu : AZ Alkmaar n’a inscrit qu’un but (objectif : 2+)\n• Erreur d’analyse : la cote de 1,16 a été assimilée à de la sécurité alors que le pari exigeait toujours deux buts\n• Leçon : éliminer les petites cotes sans marge statistique ; elles augmentent peu le combiné mais peuvent le faire perdre entièrement"],
    ["daily-2026-09-12", "Al-Nassr +1,5 but", "✕ Perdu : Al-Nassr n’a inscrit qu’un but (objectif : 2+)\n• Erreur d’analyse : le potentiel offensif et le nom de l’équipe ont été surévalués par rapport à la marge réelle offerte par la cote\n• Leçon : ne pas ajouter un favori à faible cote pour atteindre la cote totale ; le 2+ buts doit rester une value autonome"],
    ["daily-2026-09-14", "AS Roma +2,5 cartons", "✕ Perdu : l’AS Roma n’a reçu que 2 cartons alors qu’il en fallait au moins 3\n• Erreur d’analyse : la moyenne élevée de Fabio Maresca a été surpondérée ; le faible volume de jaunes observé chez Torino en début de saison réduisait le potentiel disciplinaire de l’affiche\n• Leçon : pour un marché cartons équipe, l’arbitre ne suffit pas ; intégrer les moyennes récentes des deux clubs et éviter une ligne +2,5 sans tendance d’équipe solide"],
    ["daily-2026-09-14", "Inter Milan moins de 3,5 buts d’équipe", "✕ Perdu : l’Inter a inscrit 5 buts (maximum attendu : 3)\n• Erreur d’analyse : l’under plafonnait une attaque capable d’accélérer fortement et le scénario ouvert du match n’était pas suffisamment couvert\n• Leçon : éviter les unders sur une équipe offensive dominante sans signaux convergents de rythme bas ; ce marché offre peu de recours si le match s’ouvre tôt"],
    ["daily-2026-09-16", "Pologne -1,5 set", "✕ Perdu : la Pologne s’est inclinée 2-3 et n’a pas couvert le handicap de -1,5 set\n• Erreur d’analyse : le match se jouait à Sofia, en Bulgarie ; l’avantage du terrain et la pression du public bulgare n’ont pas été suffisamment pondérés\n• Leçon : le risque d’un match serré en cinq sets était plus élevé que prévu ; un handicap Pologne -1,5 était trop agressif dans ce contexte"],
    ["daily-2026-09-16", "Oui — les deux équipes marquent", "✕ Perdu : Benfica s’est imposé 2-0 et l’AC Milan n’a pas marqué\n• Erreur d’analyse : le BTTS exigeait deux validations indépendantes, mais la capacité du Milan à marquer face à Benfica n’était pas assez sécurisée dans ce contexte européen\n• Leçon : ne retenir le BTTS que si les deux attaques et les deux défenses donnent des signaux concordants ; sinon privilégier le côté d’équipe présentant la meilleure value"],
  ] as const;
  for (const [externalId, label, rationale] of lessons) {
    await env.DB.prepare(
      `UPDATE selections SET rationale = ? WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?
       )`
    ).bind(rationale, label, owner, externalId).run();
  }
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function correctLeaguesFixturesAndScores(owner: string) {
  const importKey = "leagues-fixtures-scores-v19";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;

  const updates = [
    ["capture-2026-08-30-b", "Plus de 1,5 but", "AS Monaco – Olympique Marseille", "AS Monaco – Olympique Marseille", "Ligue 1", "2-0", null],
    ["capture-2026-08-30-b", "Plus de 1,5 but", "FC Famalicão – Gil Vicente FC", "FC Famalicão – Gil Vicente FC", "Liga Portugal", "0-0", null],
    ["200014020893", "FC Copenhagen +1,5 but", "FC Copenhagen – Sonderjyske", "FC Copenhagen – Sonderjyske", "Superliga", "3-1", null],
    ["20001414051", "BSC Young Boys +1,5 but", "FC Zurich – BSC Young Boys", "FC Zurich – BSC Young Boys", "Super League", "2-4", null],
    ["current-2026-09-02", "US Sassuolo Calcio +1,5 but", "US Sassuolo Calcio – Frosinone", "US Sassuolo Calcio – Frosinone", "Coppa Italia", "1-1", null],
    ["current-2026-09-02", "FC St. Gallen +1,5 but", "Grasshoppers – FC St. Gallen", "Grasshoppers – FC St. Gallen", "Super League", "2-0", null],
    ["current-2026-09-02", "Rangers FC +0,5 but", "Falkirk – Rangers FC", "Falkirk – Rangers FC", "Premiership", "1-2", null],
    ["daily-2026-09-03", "Al-Qadsiah FC +1,5 but", "Al-Diriyah – Al-Qadsiah FC", "Al-Diriyah – Al-Qadsiah FC", "Saudi Pro League", "0-2", null],
    ["daily-2026-09-04", "Galatasaray +1,5 but", "Galatasaray", "Başakşehir – Galatasaray", "Süper Lig", "2-3", "✓ Réussi : Galatasaray a inscrit 3 buts à Başakşehir (objectif : 2+)"],
    ["daily-2026-09-08", "Al-Ittihad +1,5 but", "Al-Ittihad", "Al-Ittihad FC – Al-Fayha", "Saudi Pro League", "2-1", "✓ Réussi : Al-Ittihad a inscrit 2 buts contre Al-Fayha (objectif : 2+)"],
    ["daily-2026-09-08", "Borussia Dortmund +1,5 but", "Borussia Dortmund", "Borussia Dortmund – Villarreal", "Ligue des champions", "3-2", "✓ Réussi : Dortmund a inscrit 3 buts contre Villarreal (objectif : 2+)"],
    ["daily-2026-09-11", "Beşiktaş +1,5 but", "Beşiktaş", "Beşiktaş – Erzurumspor", "Süper Lig", "3-0", "✓ Réussi : Beşiktaş a inscrit 3 buts contre Erzurumspor (objectif : 2+)"],
    ["daily-2026-09-11", "Al-Ahli +1,5 but", "Al-Ahli", "Al-Ahli – Al-Hazem", "Saudi Pro League", "3-1", "✓ Réussi : Al-Ahli a inscrit 3 buts contre Al-Hazem (objectif : 2+)"],
    ["daily-2026-09-11", "AZ Alkmaar +1,5 but", "AZ Alkmaar", "AZ Alkmaar – Willem II", "Eredivisie", "1-1", "✕ Perdu : AZ Alkmaar n’a inscrit qu’un but contre Willem II (objectif : 2+)\n• Erreur d’analyse : la cote de 1,16 a été assimilée à de la sécurité alors que le pari exigeait toujours deux buts\n• Leçon : éliminer les petites cotes sans marge statistique ; elles augmentent peu le combiné mais peuvent le faire perdre entièrement"],
    ["daily-2026-09-12", "Borussia Dortmund -3,5 buts", "Borussia Dortmund", "Borussia Dortmund – SC Paderborn", "Bundesliga", "3-0", "✓ Réussi : Dortmund a inscrit 3 buts contre Paderborn et est resté sous 3,5 buts d’équipe"],
    ["daily-2026-09-12", "Al-Nassr +1,5 but", "Al-Nassr", "Al-Khaleej – Al-Nassr", "Saudi Pro League", "1-1", "✕ Perdu : Al-Nassr n’a inscrit qu’un but contre Al-Khaleej (objectif : 2+)\n• Erreur d’analyse : le potentiel offensif et le nom de l’équipe ont été surévalués par rapport à la marge réelle offerte par la cote\n• Leçon : ne pas ajouter un favori à faible cote pour atteindre la cote totale ; le 2+ buts doit rester une value autonome"],
    ["daily-2026-09-12", "Real Madrid moins de 4,5 buts d’équipe", "Real Madrid", "Real Madrid – Rayo Vallecano", "La Liga", "4-1", "✓ Réussi : le Real Madrid a inscrit 4 buts contre le Rayo Vallecano et est resté juste sous 4,5 buts d’équipe"],
  ] as const;
  for (const [externalId, label, oldEventName, eventName, league, score, rationale] of updates) {
    await env.DB.prepare(
      `UPDATE selections SET event_name = ?, league = ?, score = ?, rationale = COALESCE(?, rationale)
       WHERE selection_label = ? AND ticket_id = (
         SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?
       ) AND event_name = ?`
    ).bind(eventName, league, score, rationale, label, owner, externalId, oldEventName).run();
  }
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function completeG1(owner: string) {
  const importKey = "complete-g1-real-madrid-v7";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(
    `INSERT INTO selections (ticket_id, sort_order, sport, event_name, market_type, direction, line, selection_label, odds, status, rationale)
     SELECT id, 2, 'Football', 'Real Madrid', 'Buts équipe', 'Moins de', 4.5,
       'Real Madrid moins de 4,5 buts d’équipe', 1.25, 'won',
       '✓ Réussi : Real Madrid est resté sous 4,5 buts d’équipe'
     FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-12'
       AND NOT EXISTS (
         SELECT 1 FROM selections WHERE ticket_id = tickets.id
           AND selection_label = 'Real Madrid moins de 4,5 buts d’équipe'
       )`
  ).bind(owner).run();
  await env.DB.prepare(
    `UPDATE tickets SET total_odds = 2.19,
      note = 'Importé depuis 20260912 G1.PNG · troisième sélection complétée manuellement'
     WHERE owner_email = ? AND external_id = 'daily-2026-09-12'`
  ).bind(owner).run();
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function enrichRefereeRatios(owner: string) {
  const importKey = "referee-card-ratios-v9";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;
  const updates = [
    ["daily-2026-09-05", "Leeds United +1,5 carton", "Stuart Attwell · 4,40 cartons/match"],
    ["daily-2026-09-05", "Volos NFC +1,5 carton", "Athanassios Tzilos · 4,83 cartons/match"],
    ["daily-2026-09-06", "Plus de 2,5 cartons", "Jan Boterberg · 3,76 cartons/match"],
    ["daily-2026-09-07", "Plus de 3,5 cartons", "Paride Tremolada · 5,01 cartons/match"],
    ["daily-2026-09-14", "Plus de 2,5 cartons", "Fabio Maresca · 5,02 cartons/match"],
  ] as const;
  for (const [externalId, label, referee] of updates) {
    await env.DB.prepare(
      `UPDATE selections SET referee = ? WHERE selection_label = ? AND ticket_id = (
        SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?
      )`
    ).bind(referee, label, owner, externalId).run();
  }
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function enrichHistoricalLeagues(owner: string) {
  const importKey = "historical-leagues-v12";
  const existing = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(
    `UPDATE selections SET league = 'Championnat d’Europe' WHERE sport IN ('Volley', 'Volleyball') AND ticket_id IN (
      SELECT id FROM tickets WHERE owner_email = ?
    )`
  ).bind(owner).run();
  const rules = [
    ["Bundesliga", "%Bayern%"], ["Bundesliga", "%Dortmund%"], ["Bundesliga", "%Hamburger%"], ["Bundesliga", "%Hoffenheim%"],
    ["Serie A", "%Milan%"], ["Serie A", "%Fiorentina%"], ["Serie A", "%Frosinone%"], ["Serie A", "%Lazio%"], ["Serie A", "%Genoa%"], ["Serie A", "%Torino%"], ["Serie A", "%Udinese%"], ["Serie A", "%Atalanta%"], ["Serie A", "%Bologna%"],
    ["Premier League", "%Liverpool%"], ["Premier League", "%Manchester%"], ["Premier League", "%Crystal Palace%"], ["Premier League", "%Nottingham Forest%"], ["Premier League", "%Brighton%"], ["Premier League", "%Leeds%"],
    ["Championship", "%Middlesbrough%"], ["Championship", "%Millwall%"],
    ["La Liga", "%Barcelona%"], ["La Liga", "%Real Madrid%"], ["La Liga", "%Elche%"], ["La Liga", "%Valence%"],
    ["Liga Portugal", "%Benfica%"], ["Liga Portugal", "%Arouca%"], ["Eredivisie", "%PSV%"], ["Eredivisie", "%Ajax%"], ["Eredivisie", "%AZ Alkmaar%"],
    ["Ligue 1", "%Paris Saint-Germain%"], ["Saudi Pro League", "%Al-Hilal%"], ["Saudi Pro League", "%Al-Ahli%"], ["Saudi Pro League", "%Al-Ittihad%"], ["Saudi Pro League", "%Al-Nassr%"],
    ["Super League grecque", "%Volos%"], ["Super League grecque", "%Olympiacos%"], ["Jupiler Pro League", "%Anderlecht%"], ["Jupiler Pro League", "%Genk%"], ["Süper Lig", "%Beşiktaş%"], ["Süper Lig", "%Besiktas%"],
  ] as const;
  for (const [league, pattern] of rules) {
    await env.DB.prepare(
      `UPDATE selections SET league = ? WHERE league IS NULL AND ticket_id IN (
        SELECT id FROM tickets WHERE owner_email = ?
      ) AND (event_name LIKE ? OR selection_label LIKE ?)`
    ).bind(league, owner, pattern, pattern).run();
  }
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, importKey, new Date().toISOString()).run();
}

async function importL3(owner: string) {
  const importKey = "daily-ticket-2026-09-30-l3-v31";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  const ticket = latestDailyTickets.find((item) => item.externalId === "daily-2026-09-30");
  if (ticket) await insertTicket(owner, ticket);
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function updateL3DefensiveOppositionLesson(owner: string) {
  const importKey = "l3-defensive-opposition-gate-v32";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  await env.DB.prepare(`UPDATE selections SET market_type = 'Buts équipe', selection_label = 'Olympique Lyonnais (F) +1,5 but', rationale = ?
    WHERE ticket_id = (SELECT id FROM tickets WHERE owner_email = ? AND external_id = 'daily-2026-09-30') AND sort_order = 0`).bind(
    "✕ L3 — Lyon F O1,5 perdu : Lyon–Chelsea 0-0\n• Erreur : nous avons beaucoup valorisé la forme offensive de Lyon et son historique de buts, sans démontrer la probabilité que cette attaque marque deux fois contre Chelsea, une défense d’élite\n• Prix : la cote 1,47 implique environ 68 % de réussite ; avec notre marge de sécurité de 5 points, l’estimation indépendante A devait atteindre environ 73 % ou plus, ce qui n’était pas établi\n• Defensive Opposition Gate obligatoire : contrôler la production offensive récente (xG, tirs cadrés, grosses occasions), la qualité défensive adverse (xGA, tirs cadrés concédés, clean sheets et niveau des adversaires), la fréquence réelle de O1,5 contre des équipes comparables et le game state probable\n• Règle : contre une défense d’élite, appliquer une pénalité à A ; si A n’est plus supérieur ou égal au marché B dévigé plus notre marge, décision NO BET\n• Comparaison : Bayern contre Benfica et Lyon contre Chelsea ne devaient pas être traités comme deux O1,5 équivalents simplement parce que les deux attaques étaient fortes\n• Leçon : forme offensive ≠ probabilité de 2+ buts. Contre une défense élite, exiger une preuve statistique renforcée et un edge supérieur\n• Discipline de série : viser une 5e victoire ne doit jamais abaisser le seuil de validation ; le ticket n°5 passe exactement les mêmes gates que le n°1",
    owner
  ).run();
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function importSettledM1(owner: string) {
  const importKey = "october-m1-settled-v34";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  const ticket: TicketInput =
{ externalId: "daily-2026-10-01", ticketDate: "2026-10-01", title: "Combiné M1", status: "lost", totalOdds: 2.04, source: "capture", note: "Marcelo 1 perdu · importé depuis image(20261005-122506).png", selections: [
    { sport: "Football", league: "UEFA Nations League", eventName: "Pays de Galles – Norvège", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Norvège +1,5 but", odds: 1.42, status: "lost", score: "2-1", rationale: "✕ Perdu : la Norvège n’a inscrit qu’un but lors de sa défaite 2-1. L’expulsion de Torbjørn Heggem au début de la seconde période a encore réduit sa capacité à aller chercher un deuxième but.\n• Leçon : le potentiel offensif et la présence de joueurs majeurs ne suffisent pas ; le Defensive Opposition Gate et le scénario de match doivent rester pleinement validés." },
    { sport: "Football", league: "UEFA Nations League", eventName: "Allemagne – Serbie", marketType: "Cartons match", direction: "Plus de", line: 2.5, selectionLabel: "Plus de 2,5 cartons", odds: 1.44, status: "lost", score: "2-0 · 2 cartons", referee: "Espen Eskås · 4,11 cartons/match", rationale: "✕ Perdu : seulement 2 cartons ont été distribués, contre un minimum requis de 3.\n• Erreur : la moyenne de l’arbitre Espen Eskås a été trop valorisée face au profil réel des deux équipes et au scénario d’un match largement maîtrisé par l’Allemagne.\n• Leçon : la moyenne arbitrale ne valide jamais seule un marché cartons ; contrôler aussi les moyennes des équipes, l’enjeu et le game state probable." },
  ] };
  await insertTicket(owner, ticket);
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function importOctoberN1N2(owner: string) {
  const importKey = "october-history-n1-n2-v33";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;
  const tickets: TicketInput[] = [
  { externalId: "daily-2026-10-02", ticketDate: "2026-10-02", title: "Combiné N1", status: "won", totalOdds: 2.44, source: "conversation", note: "Neymar 1 gagnant · deux sélections validées", selections: [
    { sport: "Football", league: "UEFA Nations League", eventName: "Bosnie-Herzégovine – Suède", marketType: "Cartons match", direction: "Moins de", line: 4.5, selectionLabel: "Moins de 4,5 cartons", odds: 1.78, status: "won", rationale: "✓ Réussi : le match est resté sous la ligne de 4,5 cartons" },
    { sport: "Football", league: "UEFA Nations League", eventName: "Lettonie – Monténégro", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but", odds: 1.37, status: "won", rationale: "✓ Réussi : le match a produit au moins deux buts" },
  ] },
  { externalId: "daily-2026-10-05", ticketDate: "2026-10-05", title: "Combiné N2", status: "pending", totalOdds: 2.52, source: "conversation", note: "Neymar 2 en attente · publication du 05/10/2026", selections: [
    { sport: "Football", league: "International", eventName: "Italie", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Italie +1,5 but", odds: 1.44, status: "pending", rationale: "Sélection STANDARD : estimation indépendante A autour de 74–76 %, sous réserve du contrôle complet des compositions, absences, adversaire et prix dévigé." },
    { sport: "Football", league: "International", eventName: "Bosnie-Herzégovine – Pologne", marketType: "Cartons match", direction: "Plus de", line: 4.5, selectionLabel: "Plus de 4,5 cartons", odds: 1.75, status: "pending", referee: "Jérémie Pignard · 4,39 cartons/match · 4,8 sur ses 5 derniers", rationale: "Valeur principale du ticket : A2 59,5 %, marché B 53,6 %, edge +5,9 points et EV +4,1 %. Jérémie Pignard affiche 4,39 cartons par match sur 154 rencontres, avec 46 % d’Over 4,5." },
  ] },
  ];
  for (const ticket of tickets) await insertTicket(owner, ticket);
  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}


async function settleN2AndImportN3(owner: string) {
  const importKey = "october-n2-settled-n3-v35";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;

  const n2 = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?").bind(owner, "daily-2026-10-05").first<{ id: number }>();
  if (n2) {
    await env.DB.prepare("UPDATE tickets SET status = ?, note = ? WHERE id = ?").bind("won", "Neymar 2 gagnant · Italie 3-1 Turquie · Bosnie-Herzégovine–Pologne : 6 jaunes, Over 4,5 validé", n2.id).run();
    await env.DB.prepare("UPDATE selections SET status = 'won', score = CASE WHEN selection_label LIKE 'Italie%' THEN 'Italie 3-1 Turquie' ELSE '6 cartons jaunes' END WHERE ticket_id = ?").bind(n2.id).run();
  }

  await insertTicket(owner, {
    externalId: "daily-2026-10-06",
    ticketDate: "2026-10-06",
    title: "Combiné N3",
    status: "lost",
    totalOdds: 2.84,
    source: "conversation",
    note: "Neymar 3 perdu · Croatie +0,5 validé, Islande +1,5 perdu. Post-mortem : répétition du même échec K5 contre l'Estonie ; Repeat Failure Gate ajouté.",
    selections: [
      { sport: "Football", league: "UEFA Nations League", eventName: "Estonie – Islande", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Islande +1,5 but", odds: 1.75, status: "lost", score: "0-0", rationale: "✕ Perdu : Islande 0 but. Erreur méthodologique majeure : K5 avait déjà perdu sur Islande +1,5 contre ce même adversaire. Le Lesson Compliance Gate aurait dû exiger une preuve de changement matériel avant de requalifier ce marché." },
      { sport: "Football", league: "UEFA Nations League", eventName: "Croatie – Espagne", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "Croatie +0,5 but", odds: 1.62, status: "won", score: "1-2", rationale: "✓ Réussi : la Croatie a marqué. Protective Line Gate respecté : le O0,5 avait une justification propre et n'était pas un simple rabattement depuis O1,5." },
    ],
  });

  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}


async function importOctoberO1AndP1(owner: string) {
  const importKey = "october-o1-p1-verified-v37";
  const existing = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (existing) return;

  await insertTicket(owner, {
    externalId: "daily-2026-10-07", ticketDate: "2026-10-07", title: "Combiné O1", status: "lost", totalOdds: 2.45,
    source: "conversation", sport: "Multi-sports", note: "Oscar 1 perdu · 0/2",
    selections: [
      { sport: "Football", league: "Brasileirão Série A", eventName: "Botafogo – Vasco da Gama", marketType: "Cartons match", direction: "Plus de", line: 4.5, selectionLabel: "Plus de 4,5 cartons", odds: 1.47, status: "lost", score: "1-2 · 1 carton jaune joueur", referee: "Bruno Arleu de Araujo · 5,86 cartons/match", rationale: "✕ Perdu : Botafogo 1-2 Vasco, avec un seul carton jaune joueur (Ferraresi).\n• Erreur : la moyenne élevée de Bruno Arleu de Araujo (5,86 cartons/match) a été surpondérée face au profil réel de l’affiche.\n• Leçon : l’arbitre ne valide jamais seul un Over cartons ; exiger les profils disciplinaires des deux équipes, une probabilité A indépendante, le marché B dévigé et le scénario du match." },
      { sport: "Volleyball", league: "Finlande", eventName: "Kangasala – adversaire non documenté", marketType: "Handicap sets", direction: "Pour", line: -1.5, selectionLabel: "Kangasala -1,5 set", odds: 1.67, status: "lost", score: "2-3", rationale: "✕ Perdu : Kangasala s’est incliné 2-3 et n’a pas couvert le handicap de -1,5 set.\n• Leçon : intégrer lieu, forme récente, rotations et probabilité d’un match en quatre ou cinq sets." },
    ],
  });
  await insertTicket(owner, {
    externalId: "daily-2026-10-10", ticketDate: "2026-10-10", title: "Combiné P1", status: "won", totalOdds: 2.08,
    source: "conversation", note: "Pelé 1 gagnant · 3/3 validé",
    selections: [
      { sport: "Football", league: "Bundesliga", eventName: "FC Augsburg – FC Bayern München", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Bayern +1,5 but", odds: 1.12, status: "won", score: "2-2", rationale: "✓ Réussi : le Bayern a inscrit 2 buts." },
      { sport: "Football", league: "Serie A", eventName: "Inter Milan – Parme", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Inter +1,5 but", odds: 1.20, status: "won", score: "3-0", rationale: "✓ Réussi : l’Inter a inscrit 3 buts." },
      { sport: "Football", league: "Premier League", eventName: "Arsenal – Leeds United", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Arsenal +1,5 but", odds: 1.55, status: "won", score: "2-1", rationale: "✓ Réussi : Arsenal a inscrit les 2 buts nécessaires." },
    ],
  });

  const o1 = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND external_id = ?").bind(owner, "daily-2026-10-07").first<{ id: number }>();
  if (o1) {
    await env.DB.prepare("UPDATE tickets SET status = 'lost', total_odds = 2.45, note = 'Oscar 1 perdu · 0/2' WHERE id = ?").bind(o1.id).run();
    await env.DB.prepare("UPDATE selections SET league = 'Brasileirão Série A', event_name = 'Botafogo – Vasco da Gama', status = 'lost', score = '1-2 · 1 carton jaune joueur', referee = 'Bruno Arleu de Araujo · 5,86 cartons/match', rationale = ? WHERE ticket_id = ? AND sort_order = 0").bind("✕ Perdu : Botafogo 1-2 Vasco, avec un seul carton jaune joueur (Ferraresi).\n• Erreur : la moyenne élevée de l’arbitre a été surpondérée.\n• Leçon : l’arbitre ne valide jamais seul un Over cartons ; exiger les profils des deux équipes, une probabilité A indépendante et le marché B dévigé.", o1.id).run();
    await env.DB.prepare("UPDATE selections SET league = 'Finlande', event_name = 'Kangasala – adversaire non documenté', status = 'lost', score = '2-3', rationale = ? WHERE ticket_id = ? AND sort_order = 1").bind("✕ Perdu : Kangasala s’est incliné 2-3 et n’a pas couvert le handicap de -1,5 set.\n• Leçon : intégrer lieu, forme récente, rotations et probabilité d’un match en quatre ou cinq sets.", o1.id).run();
  }

  await env.DB.prepare(`INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING`).bind(owner, importKey, new Date().toISOString()).run();
}

async function importSettledQ2(owner: string) {
  const importKey = "settled-q2-2026-10-14-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
    externalId: "daily-2026-10-14", ticketDate: "2026-10-14", title: "Combiné Q2",
    status: "lost", totalOdds: 2.42, source: "conversation",
    note: "Quinho 2 perdu · 2/3 sélections gagnantes · résultats communiqués et confirmés par Anthony. Le cinquième but de Feyenoord–Como à 90+5 fait perdre le moins de 4,5 buts.",
    selections: [
      { sport: "Football", league: "Championship", eventName: "Portsmouth – Sheffield United", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but dans le match", odds: 1.35, status: "won", score: "3-2", rationale: "✓ Gagné : cinq buts, seuil de deux buts atteint." },
      { sport: "Football", league: "Ligue des champions", eventName: "Real Betis Balompié – FC Porto", marketType: "Buts équipe", direction: "Plus de", line: 0.5, selectionLabel: "FC Porto +0,5 but", odds: 1.37, status: "won", score: "1-2", rationale: "✓ Gagné : Porto a inscrit deux buts." },
      { sport: "Football", league: "Ligue des champions", eventName: "Feyenoord – Como 1907", marketType: "Buts match", direction: "Moins de", line: 4.5, selectionLabel: "Moins de 4,5 buts dans le match", odds: 1.31, status: "lost", score: "2-3", rationale: "✕ Perdu : cinq buts au total, avec le cinquième à 90+5. Audit à mener sur l’estimation du risque de cinq buts ; ne pas attribuer l’échec uniquement au timing." },
    ],
  };
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("Q2 import could not resolve ticket");
    ticket = { id };
  }
  await env.DB.prepare("UPDATE tickets SET title = ?, status = 'lost', total_odds = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.totalOdds, input.note, ticket.id, owner).run();
  for (const [index, selection] of input.selections.entries()) {
    await env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index).run();
  }
  await env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()).run();
}


async function importSettledR1(owner: string) {
  const importKey = "settled-r1-2026-10-15-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
    externalId: "daily-2026-10-15", ticketDate: "2026-10-15", title: "Combiné R1",
    sport: "Multi-sports", status: "lost", totalOdds: 2.04, stake: 50, source: "conversation",
    note: "Rivaldo 1 perdu · mise 50 € · perte nette 50 € · Benfica moins de 3,5 buts équipe perdant, Padova −1,5 set gagnant. Ticket et cotes repris du ticket Betano validé ; résultats retrouvés dans le suivi du 16 octobre.",
    selections: [
      { sport: "Football", league: "Ligue Europa", eventName: "SL Benfica – Celtic FC", marketType: "Buts équipe", direction: "Moins de", line: 3.5, selectionLabel: "SL Benfica moins de 3,5 buts équipe", odds: 1.44, status: "lost", score: "4-1", rationale: "✕ Perdu : Benfica a marqué quatre buts, dépassant le maximum de trois autorisé. Le marché concernait les buts de Benfica uniquement." },
      { sport: "Volleyball", league: "Italie · Serie A2 féminine", eventName: "Padova (F) – Casalmaggiore (F)", marketType: "Volleyball Handicap sets", direction: "Handicap", line: -1.5, selectionLabel: "Padova (F) −1,5 set", odds: 1.42, status: "won", score: "3-0", rationale: "✓ Gagné : Padova s’impose 3–0 et couvre le handicap −1,5 set." },
    ],
  };
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("R1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importSettledS1(owner: string) {
  const importKey = "settled-s1-2026-10-16-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-16",
  "ticketDate": "2026-10-16",
  "title": "Combiné S1",
  "sport": "Football",
  "status": "lost",
  "totalOdds": 2.21,
  "stake": 50,
  "source": "conversation",
  "note": "S1 perdu · mise 50 € · perte nette 50 € · 1/3 sélections gagnantes. Ticket et cotes repris de la capture Betano validée ; résultats confirmés par Anthony : Le Mans 0–3 Toulouse, Heerenveen 4–0 Excelsior, Burnley 1–2 Wolves.",
  "selections": [
    {
      "sport": "Football",
      "league": "France",
      "eventName": "Le Mans UC 72 – Toulouse FC",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "Le Mans UC 72 +0,5 but",
      "odds": 1.3,
      "status": "lost",
      "score": "0-3",
      "rationale": "✕ Perdu : Le Mans ne marque pas. La ligne +0,5 exigeait au moins un but de cette équipe."
    },
    {
      "sport": "Football",
      "league": "Eredivisie",
      "eventName": "SC Heerenveen – Excelsior Rotterdam",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "Excelsior Rotterdam +0,5 but",
      "odds": 1.33,
      "status": "lost",
      "score": "4-0",
      "rationale": "✕ Perdu : Excelsior ne marque pas. La ligne +0,5 exigeait au moins un but des visiteurs."
    },
    {
      "sport": "Football",
      "league": "Premier League",
      "eventName": "Burnley FC – Wolverhampton Wanderers",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.28,
      "status": "won",
      "score": "1-2",
      "rationale": "✓ Gagné : trois buts au total, seuil de deux buts atteint."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("S1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importSettledT1(owner: string) {
  const importKey = "settled-t1-2026-10-17-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-17",
  "ticketDate": "2026-10-17",
  "title": "Combiné T1",
  "sport": "Multi-sports",
  "status": "won",
  "totalOdds": 2.32,
  "stake": 50,
  "source": "conversation",
  "note": "T1 gagnant · 3/3 sélections validées · cote Betano 2,32 · mise 50 € · retour brut 116 € · bénéfice net 66 €. Ticket final repris de la capture du 17 octobre ; première victoire de la série T.",
  "selections": [
    {
      "sport": "Volleyball",
      "league": "France · Ligue A masculine",
      "eventName": "Tourcoing – Narbonne",
      "marketType": "Volleyball Handicap sets",
      "direction": "Handicap",
      "line": -1.5,
      "selectionLabel": "Tourcoing −1,5 set",
      "odds": 1.55,
      "status": "won",
      "score": "3-0",
      "rationale": "✓ Gagné : Tourcoing s’impose 3–0 et couvre le handicap −1,5 set. Résultat confirmé par Anthony."
    },
    {
      "sport": "Football",
      "league": "Scottish Premiership",
      "eventName": "Hibernian FC – Falkirk",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.24,
      "status": "won",
      "score": "1-2",
      "rationale": "✓ Gagné : trois buts au total. Résultat confirmé par le calendrier officiel SPFL du 17 octobre 2026."
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Bologna FC – Inter Milan",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.21,
      "status": "won",
      "score": "1-3",
      "rationale": "✓ Gagné : quatre buts au total. Résultat confirmé par le compte rendu officiel de Bologne du 17 octobre 2026."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("T1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importSettledT2(owner: string) {
  const importKey = "settled-t2-2026-10-18-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-18",
  "ticketDate": "2026-10-18",
  "title": "Combiné T2",
  "sport": "Football",
  "status": "won",
  "totalOdds": 2.51,
  "stake": 50,
  "source": "conversation",
  "note": "T2 gagnant · 3/3 sélections validées · mise 50 € · retour brut 125,50 € · bénéfice net 75,50 €. Ticket final : Utrecht marque, Cambuur marque et Milan–Atalanta plus de 1,5 but. Deuxième victoire de la série T.",
  "selections": [
    {
      "sport": "Football",
      "league": "Eredivisie",
      "eventName": "FC Twente Enschede – FC Utrecht",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "FC Utrecht +0,5 but",
      "odds": 1.47,
      "status": "won",
      "score": "1-2",
      "rationale": "✓ Gagné : Utrecht inscrit deux buts. Résultat confirmé par le compte rendu officiel du FC Utrecht."
    },
    {
      "sport": "Football",
      "league": "Eredivisie",
      "eventName": "SC Cambuur – AZ Alkmaar",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "SC Cambuur +0,5 but",
      "odds": 1.39,
      "status": "won",
      "score": "2-2",
      "rationale": "✓ Gagné : Cambuur inscrit deux buts. Résultat confirmé par le résumé officiel du club."
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "AC Milan – Atalanta",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.23,
      "status": "won",
      "score": "3-2",
      "rationale": "✓ Gagné : cinq buts au total. Résultat confirmé par le compte rendu officiel de l’AC Milan."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("T2 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledT3(owner: string) {
  const importKey = "settled-t3-2026-10-19-v2";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-19",
  "ticketDate": "2026-10-19",
  "title": "Combiné T3",
  "sport": "Football",
  "status": "lost",
  "totalOdds": 2.22,
  "stake": 50,
  "source": "conversation",
  "note": "T3 perdu · 0/2 sélections validées · mise 50 € · perte nette 50 €. Ticket final confirmé dans le chat : Parma +0,5 but et Trabzonspor–Beşiktaş plus de 2,5 buts match. La victoire 2–0 de Trabzonspor ne valide pas le marché de trois buts minimum. Fin de la série T après deux victoires.",
  "selections": [
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Parma Calcio 1913 – Torino FC",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "Parma Calcio 1913 +0,5 but",
      "odds": 1.45,
      "status": "lost",
      "score": "0-3",
      "rationale": "✕ Perdu : Parma ne marque pas. Résultat confirmé par le compte rendu officiel du Parma Calcio."
    },
    {
      "sport": "Football",
      "league": "Süper Lig",
      "eventName": "Trabzonspor – Beşiktaş JK",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 2.5,
      "selectionLabel": "Plus de 2,5 buts dans le match",
      "odds": 1.53,
      "status": "lost",
      "score": "2-0",
      "rationale": "✕ Perdu : seulement deux buts, trois étaient requis. La victoire de Trabzonspor ne suffisait pas à valider cette sélection. Résultat confirmé par le site officiel de Trabzonspor."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("T3 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importSettledU1(owner: string) {
  const importKey = "settled-u1-2026-10-20-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-20",
  "ticketDate": "2026-10-20",
  "title": "Combiné U1",
  "sport": "Football",
  "status": "won",
  "totalOdds": 2.08,
  "stake": 50,
  "source": "conversation",
  "note": "U1 gagnant · 2/2 sélections validées · cote Betano 2,08 · mise habituelle 50 € · retour brut 104 € · bénéfice net 54 €. Ticket joué repris de la capture finale : Fenerbahçe +1,5 but équipe et Liverpool +1,5 but équipe. Première victoire de la série U.",
  "selections": [
    {
      "sport": "Football",
      "league": "Ligue des champions",
      "eventName": "Fenerbahçe SK – SK Slavia Praha",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Fenerbahçe SK +1,5 but",
      "odds": 1.47,
      "status": "won",
      "score": "2-2",
      "rationale": "✓ Gagné : Fenerbahçe marque deux buts, seuil atteint dès la 11e minute. Score final 2–2 confirmé par le compte rendu officiel du Slavia Praha. Le pari portait sur les buts de Fenerbahçe, pas sur sa victoire."
    },
    {
      "sport": "Football",
      "league": "Ligue des champions",
      "eventName": "Liverpool FC – Villarreal CF",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Liverpool FC +1,5 but",
      "odds": 1.42,
      "status": "won",
      "score": "4-3",
      "rationale": "✓ Gagné : Liverpool marque quatre buts, avec déjà deux buts à la mi-temps. Score final 4–3 confirmé par le compte rendu officiel du Liverpool FC."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("U1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importSettledU2(owner: string) {
  const importKey = "settled-u2-2026-10-21-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-21",
  "ticketDate": "2026-10-21",
  "title": "Combiné U2",
  "sport": "Multi-sports",
  "status": "lost",
  "totalOdds": 2.42,
  "stake": 50,
  "source": "conversation",
  "note": "Uvini 2 perdu · 1/3 sélections validées · cote finale confirmée 2,42 · mise habituelle 50 € · retour 0 € · perte nette 50 €. Résultats communiqués par Anthony dans le chat : Lublin 3–0, deux cartons jaunes sur Real–Leipzig, Inter 1–0. Fin de la série U après une victoire.",
  "selections": [
    {
      "sport": "Football",
      "league": "Ligue des champions",
      "eventName": "Real Madrid – RB Leipzig",
      "marketType": "Cartons match",
      "direction": "Plus de",
      "line": 2.5,
      "selectionLabel": "Plus de 2,5 cartons dans le match",
      "odds": 1.35,
      "status": "lost",
      "score": "2 cartons jaunes",
      "referee": "István Kovács · 4,63 cartons/match",
      "rationale": "✕ Perdu : deux cartons jaunes au total, trois étaient requis. Résultat communiqué par Anthony. Arbitre et ratio historique repris de l’analyse avant match."
    },
    {
      "sport": "Volley",
      "league": "PlusLiga · Pologne",
      "eventName": "Lublin – Trefl Gdańsk",
      "marketType": "Handicap sets",
      "direction": "Handicap",
      "line": -1.5,
      "selectionLabel": "Lublin −1,5 set",
      "odds": 1.45,
      "status": "won",
      "score": "3-0",
      "rationale": "✓ Gagné : Lublin remporte le match 3–0 et couvre le handicap de −1,5 set. Résultat communiqué par Anthony."
    },
    {
      "sport": "Football",
      "league": "Ligue des champions",
      "eventName": "Inter Milan – Shakhtar Donetsk",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.24,
      "status": "lost",
      "score": "1-0",
      "rationale": "✕ Perdu : un seul but au total, deux étaient requis. Résultat communiqué par Anthony. La victoire de l’Inter ne valide pas le marché de buts."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("U2 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("UPDATE selections SET referee = ? WHERE ticket_id = ? AND sort_order = 0").bind(input.selections[0].referee, ticket.id));
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledV1(owner: string) {
  const importKey = "settled-v1-2026-10-22-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-22",
  "ticketDate": "2026-10-22",
  "title": "Combiné V1",
  "sport": "Football",
  "status": "lost",
  "totalOdds": 2.01,
  "stake": 50,
  "source": "conversation",
  "note": "Vini Jr 1 perdu · 1/2 sélections validées · cote confirmée 2,01 · mise habituelle 50 € · perte nette 50 €. Résultats communiqués par Anthony : Juventus 2–2, Milan battu 0–3 avec une expulsion à la 28e minute. Ticket final confirmé, fin de la série V.",
  "selections": [
    {
      "sport": "Football",
      "league": "Europa League",
      "eventName": "Juventus FC – Stade Rennais",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Juventus FC +1,5 but",
      "odds": 1.47,
      "status": "won",
      "score": "2-2",
      "rationale": "✓ Gagné : la Juventus marque deux buts et atteint le seuil demandé. Score final 2–2 communiqué par Anthony. Le pari portait sur ses buts, pas sur sa victoire."
    },
    {
      "sport": "Football",
      "league": "Europa League",
      "eventName": "AC Milan – AFC Bournemouth",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "AC Milan +0,5 but",
      "odds": 1.37,
      "status": "lost",
      "score": "0-3",
      "rationale": "✕ Perdu : Milan ne marque pas lors de sa défaite 0–3. Anthony signale une expulsion milanaise à la 28e minute, fait de match ayant dégradé le contexte offensif."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("V1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledW1(owner: string) {
  const importKey = "settled-w1-2026-10-23-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-23",
  "ticketDate": "2026-10-23",
  "title": "Combiné W1",
  "sport": "Multi-sports",
  "status": "won",
  "totalOdds": 2.19,
  "stake": 50,
  "source": "conversation",
  "note": "Willian 1 gagnant · 2/2 sélections validées · cote affichée confirmée 2,19 (produit des cotes 2,1875) · mise habituelle 50 €. Stuttgart marque deux buts malgré sa défaite 2–3 ; Frýdek-Místek gagne 3–1 et couvre −1,5 set. Résultats communiqués par Anthony. Première victoire de la série W.",
  "selections": [
    {
      "sport": "Football",
      "league": "Bundesliga",
      "eventName": "VfB Stuttgart – Borussia Mönchengladbach",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "VfB Stuttgart +1,5 but",
      "odds": 1.25,
      "status": "won",
      "score": "2-3",
      "rationale": "✓ Gagné : Stuttgart inscrit deux buts, ce qui valide le plus de 1,5 but d’équipe malgré la défaite 2–3. Résultat communiqué par Anthony."
    },
    {
      "sport": "Volley",
      "league": "Extraliga féminine · Tchéquie",
      "eventName": "Frýdek-Místek (F) – České Budějovice (F)",
      "marketType": "Handicap sets",
      "direction": "Handicap",
      "line": -1.5,
      "selectionLabel": "Frýdek-Místek (F) −1,5 set",
      "odds": 1.75,
      "status": "won",
      "score": "3-1",
      "rationale": "✓ Gagné : Frýdek-Místek remporte le match 3–1, soit deux sets d’écart, et couvre le handicap −1,5 set. Résultat communiqué par Anthony."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("W1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledW2(owner: string) {
  const importKey = "settled-w2-2026-10-24-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-24",
  "ticketDate": "2026-10-24",
  "title": "Combiné W2",
  "sport": "Multi-sports",
  "status": "won",
  "totalOdds": 2.48,
  "stake": 50,
  "source": "conversation",
  "note": "Willian 2 gagnant · 3/3 sélections validées · cote confirmée 2,48 · mise habituelle 50 € · retour de référence 124 € · bénéfice net 74 €. Ticket final joué, résultats communiqués par Anthony. Deuxième victoire de la série W.",
  "selections": [
    {
      "sport": "Football",
      "league": "Bundesliga",
      "eventName": "RB Leipzig – SV Elversberg",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "RB Leipzig +1,5 but",
      "odds": 1.28,
      "status": "won",
      "score": "4-0",
      "rationale": "✓ Gagné : Leipzig marque quatre buts et dépasse les deux buts requis. Score final communiqué par Anthony."
    },
    {
      "sport": "Football",
      "league": "Championship",
      "eventName": "Portsmouth – Millwall FC",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.32,
      "status": "won",
      "score": "2-1",
      "rationale": "✓ Gagné : trois buts au total, pour un minimum requis de deux. Score final communiqué par Anthony."
    },
    {
      "sport": "Volley",
      "league": "Extraliga masculine · Tchéquie",
      "eventName": "Karlovarsko – Dukla Liberec",
      "marketType": "Handicap sets",
      "direction": "Handicap",
      "line": -1.5,
      "selectionLabel": "Karlovarsko −1,5 set",
      "odds": 1.47,
      "status": "won",
      "score": "3-0",
      "rationale": "✓ Gagné : Karlovarsko s’impose 3–0 et couvre le handicap −1,5 set. Résultat communiqué par Anthony."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("W2 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledW3(owner: string) {
  const importKey = "settled-w3-2026-10-25-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-25",
  "ticketDate": "2026-10-25",
  "title": "Combiné W3",
  "sport": "Football",
  "status": "lost",
  "totalOdds": 2.58,
  "stake": 50,
  "source": "conversation",
  "note": "Willian 3 perdu · 2/3 sélections validées · cote affichée 2,58 · mise habituelle 50 € · perte nette 50 €. Inter et Marseille valident leurs buts d’équipe ; Genoa–Venezia reste à 1–0, en dessous des deux buts requis. Résultats communiqués par Anthony. Fin de la série W après deux victoires.",
  "selections": [
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Inter Milan – AC Fiorentina",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Inter Milan +1,5 but",
      "odds": 1.34,
      "status": "won",
      "score": "2-1",
      "rationale": "✓ Gagné : l’Inter marque deux buts et valide le plus de 1,5 but d’équipe. Score final communiqué par Anthony."
    },
    {
      "sport": "Football",
      "league": "Ligue 1",
      "eventName": "Olympique Marseille – Le Havre AC",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Olympique Marseille +1,5 but",
      "odds": 1.45,
      "status": "won",
      "score": "4-3",
      "rationale": "✓ Gagné : Marseille inscrit quatre buts, au-delà des deux buts requis. Score final communiqué par Anthony."
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Genoa CFC – Venezia FC",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.33,
      "status": "lost",
      "score": "1-0",
      "rationale": "✕ Perdu : un seul but au total, deux étaient requis. La victoire de Genoa ne valide pas ce marché de buts match. Score final communiqué par Anthony."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("W3 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledX1(owner: string) {
  const importKey = "settled-x1-2026-10-26-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-26",
  "ticketDate": "2026-10-26",
  "title": "Combiné X1",
  "sport": "Football",
  "status": "won",
  "totalOdds": 2.39,
  "stake": 50,
  "source": "conversation",
  "note": "Xandão 1 gagnant · 3/3 sélections validées · cote Betano affichée 2,39 · mise 50 € confirmée par Anthony (« Toujours ») · retour de référence 119,50 € · bénéfice net 69,50 €. Résultats communiqués par Anthony, documentés dans MATCHLENS_CONTINUITY.md ; aucune vérification officielle indépendante prétendue. Première victoire de la série X.",
  "selections": [
    {
      "sport": "Football",
      "league": "La Liga",
      "eventName": "Sevilla FC – CA Osasuna",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.42,
      "status": "won",
      "score": "2-0",
      "rationale": "✓ Gagné : deux buts au total, seuil atteint. Score final communiqué par Anthony et consigné dans le suivi X1."
    },
    {
      "sport": "Football",
      "league": "League Two",
      "eventName": "Walsall FC – Salford City",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "Walsall FC +0,5 but",
      "odds": 1.32,
      "status": "won",
      "score": "2-4",
      "rationale": "✓ Gagné : Walsall marque deux buts malgré sa défaite 2–4. Le pari portait sur un but de Walsall, pas sur sa victoire. Résultat communiqué par Anthony."
    },
    {
      "sport": "Football",
      "league": "Ligue 1",
      "eventName": "Paris Saint-Germain – Olympique Lyonnais",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Paris Saint-Germain +1,5 but",
      "odds": 1.28,
      "status": "won",
      "score": "2-0",
      "rationale": "✓ Gagné : le PSG marque deux buts et valide le seuil de 1,5 but d’équipe. Résultat communiqué par Anthony."
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("X1 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledX2(owner: string) {
  const importKey = "settled-x2-2026-10-27-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-27",
  "ticketDate": "2026-10-27",
  "title": "Combiné X2",
  "sport": "Football",
  "status": "won",
  "totalOdds": 2.0448,
  "stake": 50,
  "source": "conversation",
  "note": "Xandão 2 gagnant · 2/2 sélections validées · mise habituelle 50 € · cote affichée 2,04, produit exact 1,44 × 1,42 = 2,0448 · retour potentiel calculé 102,24 € · bénéfice net de référence 52,24 €. Ticket final transmis par Anthony ; scores vérifiés auprès des sites officiels de la Serie A et du Torino FC. Deuxième victoire de la série X. Le retour calculé ne constitue pas une preuve du règlement du bookmaker.",
  "selections": [
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "AS Roma – Cagliari Calcio",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "AS Roma +1,5 but",
      "odds": 1.44,
      "status": "won",
      "score": "4-2",
      "rationale": "✓ Gagné : Roma inscrit quatre buts, au-delà des deux buts requis. Score final 4–2 confirmé par la Lega Serie A et l’AS Roma le 27/10/2026. Source : https://www.asroma.com/it/notizie/76142/la-roma-batte-il-cagliari-4-2-la-gallery-della-vittoria-giallorossa"
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Torino FC – Como 1907",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 0.5,
      "selectionLabel": "Torino FC +0,5 but",
      "odds": 1.42,
      "status": "won",
      "score": "1-3",
      "rationale": "✓ Gagné : Torino marque un but malgré sa défaite 1–3. Le pari portait sur un but de Torino, pas sur sa victoire. Score confirmé par le Torino FC le 27/10/2026. Source : https://www.torinofc.it/news/27/10/2026/torino-como-1-3_45564"
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("X2 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'won', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}

async function importSettledX3(owner: string) {
  const importKey = "settled-x3-2026-10-28-v1";
  const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
  if (done) return;
  const input: TicketInput = {
  "externalId": "daily-2026-10-28",
  "ticketDate": "2026-10-28",
  "title": "Combiné X3",
  "sport": "Football",
  "status": "lost",
  "totalOdds": 2.73315,
  "stake": 50,
  "source": "conversation",
  "note": "Xandão 3 perdu · 2/3 sélections validées · mise habituelle 50 € · perte nette 50 €. Double de la capture du 28/10 à 13:19 (Porto +1,5 but à 1,50 ; Inter +1,5 but à 1,33), complété par Anthony avec Milan–Bologna +1,5 but match à 1,37. Produit théorique 2,73315, affiché 2,73 ; cote globale du placement non confirmée. Scores finaux vérifiés : Porto 1–0 Académico Viseu, Venezia 0–2 Inter, Milan 2–4 Bologna. Fin de la série X après deux victoires.",
  "selections": [
    {
      "sport": "Football",
      "league": "Taça da Liga",
      "eventName": "FC Porto – Académico de Viseu",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "FC Porto +1,5 but",
      "odds": 1.5,
      "status": "lost",
      "score": "1-0",
      "rationale": "✕ Perdu : Porto ne marque qu’un but ; deux étaient requis. Sa victoire ne suffit pas à valider le marché de buts d’équipe. Score final confirmé par RTP le 28/10/2026. Source : https://www.rtp.pt/noticias/fc-porto/penalti-de-gimenez-garante-final-four-ao-fc-porto_d1775113"
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "Venezia FC – Inter Milan",
      "marketType": "Buts équipe",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Inter Milan +1,5 but",
      "odds": 1.33,
      "status": "won",
      "score": "0-2",
      "rationale": "✓ Gagné : deux buts sont comptabilisés pour l’Inter, seuil atteint. Score final 0–2 confirmé par le site officiel de l’Inter. Source : https://www.inter.it/en/match_center/5377"
    },
    {
      "sport": "Football",
      "league": "Serie A",
      "eventName": "AC Milan – Bologna FC",
      "marketType": "Buts match",
      "direction": "Plus de",
      "line": 1.5,
      "selectionLabel": "Plus de 1,5 but dans le match",
      "odds": 1.37,
      "status": "won",
      "score": "2-4",
      "rationale": "✓ Gagné : six buts au total, au-delà des deux requis. Sélection ajoutée explicitement par Anthony à 1,37. Score final 2–4 confirmé par le Bologna FC. Source : https://www.bolognafc.it/milan-bologna-2-4/"
    }
  ]
};
  let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
    .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
  if (!ticket) {
    const id = await insertTicket(owner, input);
    if (!id) throw new Error("X3 import could not resolve ticket");
    ticket = { id };
  }
  const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = 'lost', total_odds = ?, stake = ?, note = ? WHERE id = ? AND owner_email = ?")
    .bind(input.title, input.sport, input.totalOdds, input.stake, input.note, ticket.id, owner)];
  for (const [index, selection] of input.selections.entries()) {
    // Repair interrupted/partial imports without duplicating existing legs.
    updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score, rationale)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
      .bind(ticket.id, index, selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
    updates.push(env.DB.prepare(`UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ?, rationale = ? WHERE ticket_id = ? AND sort_order = ?`)
      .bind(selection.sport, selection.league, selection.eventName, selection.marketType, selection.direction, selection.line, selection.selectionLabel, selection.odds, selection.status, selection.score, selection.rationale, ticket.id, index));
  }
  updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
    .bind(owner, importKey, new Date().toISOString()));
  await env.DB.batch(updates);
}


async function importRecentSeriesYZ(owner: string) {
  const records: TicketInput[] = [
    {
      externalId: "series-y1-2026-10-29",
      ticketDate: "2026-10-29",
      title: "Combiné Y1",
      sport: "Football",
      status: "pending",
      totalOdds: 2.303424,
      stake: 50,
      source: "conversation",
      note: "Y1 validé dans la conversation le 29/10/2026. Benfica +1,5 but @1,29 ; Midtjylland +1,5 but @1,44 ; Al-Nassr +1,5 but @1,24. Cote théorique calculée : 2,303424 (environ 2,30). Pari effectivement joué : mise réelle de 50 €. Ticket à comptabiliser dans le suivi financier, résultat encore en attente.",
      selections: [
        { sport: "Football", eventName: "SL Benfica – adversaire non précisé dans le relevé", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "SL Benfica +1,5 but", odds: 1.29, status: "pending" },
        { sport: "Football", eventName: "FC Midtjylland – adversaire non précisé dans le relevé", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "FC Midtjylland +1,5 but", odds: 1.44, status: "pending" },
        { sport: "Football", eventName: "Al-Nassr – adversaire non précisé dans le relevé", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Al-Nassr +1,5 but", odds: 1.24, status: "pending" }
      ]
    },
    {
      externalId: "series-y2-2026-10-30",
      ticketDate: "2026-10-30",
      title: "Combiné Y2",
      sport: "Football",
      status: "lost",
      totalOdds: 2.352105,
      stake: 50,
      source: "conversation",
      note: "Y2 perdant, résultat communiqué par Anthony. Mise : 50 €. Cote affichée / théorique : environ 2,35. Deux sélections gagnantes (PSG 5–1, Club Bruges 4–2) ; Lille–Lens plus de 1,5 but match @1,35 perdant (score 1–0). Perte nette : 50 €. Résultats communiqués par l'utilisateur, sans prétendre à une vérification indépendante.",
      selections: [
        { sport: "Football", league: "Ligue 1", eventName: "Paris Saint-Germain – adversaire non précisé dans le relevé", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Paris Saint-Germain +1,5 but", odds: 1.31, status: "won", score: "5-1" },
        { sport: "Football", eventName: "Club Brugge – adversaire non précisé dans le relevé", marketType: "Buts équipe", direction: "Plus de", line: 1.5, selectionLabel: "Club Bruges +1,5 but", odds: 1.33, status: "won", score: "4-2" },
        { sport: "Football", eventName: "LOSC Lille – RC Lens", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but dans le match", odds: 1.35, status: "lost", score: "1-0" }
      ]
    },
    {
      externalId: "series-z1-2026-11-06",
      ticketDate: "2026-11-06",
      title: "Combiné Z1",
      sport: "Football",
      status: "pending",
      totalOdds: 2.230272,
      stake: 50,
      source: "conversation",
      note: "Z1 validé par Anthony le 06/11/2026. Pari effectivement joué : mise réelle de 50 €. Trois sélections en attente de résultats : Sevilla–Alavés plus de 1,5 but match @1,44 ; Toulouse–Strasbourg plus de 1,5 but match @1,21 ; Venezia–Udinese plus de 1,5 but match @1,28. Cote théorique calculée : 2,230272 (environ 2,23).",
      selections: [
        { sport: "Football", league: "La Liga", eventName: "Sevilla FC – Deportivo Alavés", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but dans le match", odds: 1.44, status: "pending" },
        { sport: "Football", league: "Ligue 1", eventName: "Toulouse FC – RC Strasbourg Alsace", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but dans le match", odds: 1.21, status: "pending" },
        { sport: "Football", league: "Serie A", eventName: "Venezia FC – Udinese Calcio", marketType: "Buts match", direction: "Plus de", line: 1.5, selectionLabel: "Plus de 1,5 but dans le match", odds: 1.28, status: "pending" }
      ]
    }
  ];

  for (const input of records) {
    const importKey = `series-${input.externalId}-v1`;
    const done = await env.DB.prepare("SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?").bind(owner, importKey).first();
    if (done) continue;
    let ticket = await env.DB.prepare("SELECT id FROM tickets WHERE owner_email = ? AND ticket_date = ? AND (external_id = ? OR title = ?) ORDER BY id LIMIT 1")
      .bind(owner, input.ticketDate, input.externalId, input.title).first<{ id: number }>();
    if (!ticket) {
      const id = await insertTicket(owner, input);
      if (!id) throw new Error(`${input.title} import could not resolve ticket`);
      ticket = { id };
    }
    const updates = [env.DB.prepare("UPDATE tickets SET title = ?, sport = ?, status = ?, total_odds = ?, stake = ?, source = ?, note = ? WHERE id = ? AND owner_email = ?")
      .bind(input.title, input.sport, input.status, input.totalOdds, input.stake, input.source, input.note, ticket.id, owner)];
    for (const [index, selection] of input.selections.entries()) {
      updates.push(env.DB.prepare(`INSERT INTO selections (ticket_id, sort_order, sport, league, event_name, market_type, direction, line, selection_label, odds, status, score)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM selections WHERE ticket_id = ? AND sort_order = ?)`)
        .bind(ticket.id, index, selection.sport, selection.league ?? null, selection.eventName, selection.marketType, selection.direction ?? null, selection.line ?? null, selection.selectionLabel, selection.odds, selection.status ?? "pending", selection.score ?? null, ticket.id, index));
      updates.push(env.DB.prepare("UPDATE selections SET sport = ?, league = ?, event_name = ?, market_type = ?, direction = ?, line = ?, selection_label = ?, odds = ?, status = ?, score = ? WHERE ticket_id = ? AND sort_order = ?")
        .bind(selection.sport, selection.league ?? null, selection.eventName, selection.marketType, selection.direction ?? null, selection.line ?? null, selection.selectionLabel, selection.odds, selection.status ?? "pending", selection.score ?? null, ticket.id, index));
    }
    updates.push(env.DB.prepare("INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?) ON CONFLICT(owner_email, import_key) DO NOTHING")
      .bind(owner, importKey, new Date().toISOString()));
    await env.DB.batch(updates);
  }
}

function nextLetter(value: string) {
  const chars = value.toUpperCase().split("");
  for (let index = chars.length - 1; index >= 0; index--) {
    if (chars[index] !== "Z") { chars[index] = String.fromCharCode(chars[index].charCodeAt(0) + 1); return chars.join(""); }
    chars[index] = "A";
  }
  return `A${chars.join("")}`;
}

async function nextSeriesTitle(owner: string) {
  const latest = await env.DB.prepare(
    `SELECT title, status FROM tickets
     WHERE owner_email = ? AND title GLOB 'Combiné [A-Z]*[0-9]*'
     ORDER BY ticket_date DESC, id DESC LIMIT 1`
  ).bind(owner).first<{ title: string; status: string }>();
  const match = latest?.title.match(/^Combiné ([A-Z]+)(\d+)$/i);
  if (!latest || !match) return "Combiné A1";
  const letter = match[1].toUpperCase();
  const position = Number(match[2]);
  return latest.status === "lost" ? `Combiné ${nextLetter(letter)}1` : `Combiné ${letter}${position + 1}`;
}

const BOOTSTRAP_STEPS = [
  seed,
  importSeptemberHistory,
  enrichSeptemberHistory,
  correctSeriesResults,
  renameHistoricalSeries,
  importRecentHistory,
  importLatestDailyTickets,
  importJ2AndNormalizeVolleyball,
  settleJ2AndImportK1,
  correctJ2ScoresAndK1Referee,
  enrichJ2MethodologyLesson,
  completeWinningK1,
  completeG1,
  enrichRefereeRatios,
  enrichHistoricalLeagues,
  correctVerifiedResults,
  completeWinningJ1,
  refineEuropeanCompetitionsAndPolandAnalysis,
  deepenLostTicketLessons,
  correctLeaguesFixturesAndScores,
  importL3,
  updateL3DefensiveOppositionLesson,
  importSettledM1,
  importOctoberN1N2,
  settleN2AndImportN3,
  importOctoberO1AndP1,
  importSettledQ2,
  importSettledR1,
  importSettledS1,
  importSettledT1,
  importSettledT2,
  importSettledT3,
  importSettledU1,
  importSettledU2,
  importSettledV1,
  importSettledW1,
  importSettledW2,
  importSettledW3,
  importSettledX1,
  importSettledX2,
  importSettledX3,
  importRecentSeriesYZ,
] as const;

// Les étapes ci-dessus sont idempotentes (chacune se protège via history_imports).
// Au lieu de les rejouer à chaque chargement de page (une cinquantaine de requêtes),
// on mémorise une fois pour toutes que la liste actuelle a été appliquée. Ajouter une
// étape change la taille de la liste, donc le marqueur, et déclenche une nouvelle passe.
async function ensureHistory(owner: string) {
  const marker = `bootstrap-complete-${BOOTSTRAP_STEPS.length}`;
  const done = await env.DB.prepare(
    "SELECT id FROM history_imports WHERE owner_email = ? AND import_key = ?"
  ).bind(owner, marker).first();
  if (done) return;
  for (const step of BOOTSTRAP_STEPS) await step(owner);
  await env.DB.prepare(
    `INSERT INTO history_imports (owner_email, import_key, imported_at) VALUES (?, ?, ?)
     ON CONFLICT(owner_email, import_key) DO NOTHING`
  ).bind(owner, marker, new Date().toISOString()).run();
}

export async function GET() {
  const user = await currentUser();
  if (!user) return json({ error: "Authentification requise" }, 401);
  const owner = adminEmail();
  await ensureHistory(owner);
  const { results: ticketRows } = await env.DB.prepare("SELECT * FROM tickets WHERE owner_email = ? ORDER BY ticket_date DESC, id DESC").bind(owner).all();
  const { results: selectionRows } = await env.DB.prepare("SELECT s.* FROM selections s JOIN tickets t ON t.id = s.ticket_id WHERE t.owner_email = ? ORDER BY s.ticket_id DESC, s.sort_order ASC").bind(owner).all();
  return json(ticketRows.map((ticket: any) => ({ ...ticket, selections: selectionRows.filter((s: any) => s.ticket_id === ticket.id).map((s: any) => normaliseStoredLegLabels(s)).map((s: any) => ({ ...s, builder_components: s.builder_components ? JSON.parse(s.builder_components) : [] })) })));
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return json({ error: "Authentification requise" }, 401);
  if (!isAdminEmail(user.email)) return json({ error: "Accès administrateur requis" }, 403);
  const owner = adminEmail();
  const input = await request.json() as TicketInput;
  if (!input.ticketDate || !input.selections?.length) return json({ error: "Ticket incomplet" }, 400);
  if (input.source !== "betano-capture" && input.selections.some((selection) => /carton/i.test(selection.marketType) && (!selection.referee || !/cartons\/match/i.test(selection.referee)))) {
    return json({ error: "Arbitre et moyenne de cartons par match requis pour chaque marché cartons" }, 400);
  }
  input.title = await nextSeriesTitle(owner);
  return json({ id: await insertTicket(owner, input) }, 201);
}
