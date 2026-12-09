"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, BarChart3, BookOpen, CalendarDays, ChevronDown, CirclePlus, Clock3, FileText, HelpCircle, History, LayoutDashboard, Menu, Milestone, ScanSearch, ShieldCheck, Trash2, Volleyball, X } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { monthlyProfitData, recentSettledTickets } from "@/lib/ticket-history";
import { ticketPerformance } from "@/lib/ticket-performance";
import LegReliability from "./leg-reliability";
import ShadowPicks from "./shadow-picks";
import TicketCapture from "./ticket-capture";

type Component = { marketType: string; selectionLabel: string; direction?: string; line?: number };
type Selection = { id: number; sport: string; league?: string; event_name: string; market_type: string; direction?: string; line?: number; selection_label: string; odds: number; status: string; score?: string; referee?: string; rationale?: string; builder_components: Component[]; model_probability?: number | null; market_probability?: number | null; odds_taken?: number | null; closing_odds?: number | null };
type Ticket = { id: number; external_id?: string; ticket_date: string; ticket_time?: string; title: string; sport: string; status: string; total_odds: number; source: string; method?: string; selections: Selection[] };
type DraftSelection = { sport: string; league: string; eventName: string; teamChoice: string; marketType: string; direction: string; line: string; selectionLabel: string; odds: string; referee: string; refereeRate: string; rationale: string };
type CalendarMatch = { country: string; league: string; date: string; home_team: string; away_team: string };

// Mois retirés des statistiques (ils restent visibles dans l’historique).
const EXCLUDED_STAT_MONTHS: string[] = [];

const statusMeta: Record<string, { label: string; cls: string }> = {
  won: { label: "Gagné", cls: "won" }, lost: { label: "Perdu", cls: "lost" },
  pending: { label: "En attente", cls: "pending" }, void: { label: "Exclu", cls: "void" },
};
const nav = [
  { id: "dashboard", label: "Combiné du jour", icon: LayoutDashboard },
  { id: "create", label: "Publication admin", icon: CirclePlus, adminOnly: true },
  { id: "history", label: "Historique", icon: History },
  { id: "stats", label: "Statistiques", icon: BarChart3 },
  { id: "lessons", label: "Analyse & leçons", icon: BookOpen },
  { id: "story", label: "À propos", icon: Milestone },
];
const footballMarkets = ["Buts équipe", "Buts match", "Résultat du match", "Cartons équipe", "Cartons match", "Corners", "Tirs cadrés", "Fautes", "Bet Builder"];
const basketballMarkets = ["Vainqueur du match", "Handicap points", "Total de points", "Points équipe", "Quart-temps", "Marché joueur"];
const volleyMarkets = ["Handicap sets", "Total de sets", "Vainqueur du match", "Score exact en sets", "Points équipe", "Total de points"];
const goalValidationSteps = [
  "Forme actuelle et distribution réelle des buts",
  "Compositions probables et absences offensives",
  "Intention tactique et scénario de match attendu",
  "Profil défensif de l’adversaire",
  "Probabilité indépendante A",
  "Probabilité du marché B après retrait de la marge",
  "Comparaison avec la cote réellement disponible",
];
const noBetDays = [
  { date: "2026-09-21", reason: "Journée pas assez riche." },
  { date: "2026-09-22", reason: "Journée pas assez riche." },
  { date: "2026-09-23", reason: "Journée pas assez riche." },
  { date: "2026-09-28", reason: "Journée pas assez riche." },
  { date: "2026-10-03", reason: "Journée pas assez riche." },
  { date: "2026-10-04", reason: "Journée pas assez riche." },
  { date: "2026-10-08", reason: "Journée pas assez riche." },
  { date: "2026-10-09", reason: "Journée pas assez riche." },
];
const countryFlags: Record<string, string> = { England:"🇬🇧", Scotland:"🏴󠁧󠁢󠁳󠁣󠁴󠁿", France:"🇫🇷", Germany:"🇩🇪", Italy:"🇮🇹", Spain:"🇪🇸", Portugal:"🇵🇹", Belgium:"🇧🇪", Netherlands:"🇳🇱", Denmark:"🇩🇰", Austria:"🇦🇹", Turkey:"🇹🇷", Switzerland:"🇨🇭", Sweden:"🇸🇪", Norway:"🇳🇴", Europe:"🇪🇺", "Saudi Arabia":"🇸🇦" };
const footballLogoSource = "football-logos.cc";
const nationalTeamCodes: Record<string, string> = {
  Albanie: "al", Albania: "al", Allemagne: "de", Germany: "de", Angleterre: "gb-eng", England: "gb-eng",
  Arménie: "am", Armenia: "am", Autriche: "at", Austria: "at", Azerbaïdjan: "az", Azerbaijan: "az",
  Belgique: "be", Belgium: "be", Biélorussie: "by", Belarus: "by", Bosnie: "ba", "Bosnie-Herzégovine": "ba",
  Bulgarie: "bg", Bulgaria: "bg", Chypre: "cy", Cyprus: "cy", Croatie: "hr", Croatia: "hr",
  Danemark: "dk", Denmark: "dk", Écosse: "gb-sct", Scotland: "gb-sct", Espagne: "es", Spain: "es",
  Estonie: "ee", Estonia: "ee", Finlande: "fi", Finland: "fi", France: "fr", Géorgie: "ge", Georgia: "ge",
  Grèce: "gr", Greece: "gr", Hongrie: "hu", Hungary: "hu", Irlande: "ie", Ireland: "ie", Islande: "is", Iceland: "is",
  "Irlande du Nord": "gb-nir", "Northern Ireland": "gb-nir",
  Israël: "il", Israel: "il", Italie: "it", Italy: "it", Kosovo: "xk", Lettonie: "lv", Latvia: "lv",
  Liechtenstein: "li", Lituanie: "lt", Lithuania: "lt", Luxembourg: "lu", Macédoine: "mk", "Macédoine du Nord": "mk",
  Malte: "mt", Malta: "mt", Moldavie: "md", Moldova: "md", Monténégro: "me", Montenegro: "me",
  Kazakhstan: "kz", Kazakstan: "kz",
  Norvège: "no", Norway: "no", "Pays-Bas": "nl", Netherlands: "nl", "Pays de Galles": "gb-wls", Wales: "gb-wls",
  Pologne: "pl", Poland: "pl", Portugal: "pt", Roumanie: "ro", Romania: "ro", Serbie: "rs", Serbia: "rs",
  Slovaquie: "sk", Slovakia: "sk", Slovénie: "si", Slovenia: "si", Suède: "se", Sweden: "se",
  Suisse: "ch", Switzerland: "ch", Tchéquie: "cz", "République tchèque": "cz", Turkey: "tr", Turquie: "tr", Ukraine: "ua",
};
const teamLogos: Record<string, string> = {
  "Académico de Viseu":"/club-logos/academico-viseu.svg",
  "CA Osasuna":"/club-logos/ca-osasuna.svg",
  "Walsall FC":"/club-logos/walsall-fc.svg",
  "Salford City":"/club-logos/salford-city.svg",
  "Olympique Lyonnais":"/club-logos/olympique-lyonnais.svg",
  "SV Elversberg":"/club-logos/sv-elversberg.svg",
  "Le Havre AC":"/club-logos/le-havre-ac.svg",
  "SK Slavia Praha":"/club-logos/sk-slavia-praha.svg",
  "Fenerbahçe SK":"/club-logos/fenerbahce-sk.svg",
  "Beşiktaş JK":"/club-logos/besiktas-jk.svg",
  "Trabzonspor":"/club-logos/trabzonspor.svg",
  "Parma Calcio 1913":"/club-logos/parma-calcio.svg",
  "SC Cambuur":"/club-logos/sc-cambuur.svg",
  "FC Twente Enschede":"/club-logos/fc-twente.svg",
  "Hibernian FC":"/club-logos/hibernian-fc.svg",
  "Wolverhampton Wanderers":"/club-logos/wolverhampton-wanderers.svg",
  "Burnley FC":"/club-logos/burnley-fc.svg",
  "Southampton FC":"/club-logos/southampton-fc.png",
  "Excelsior Rotterdam":"/club-logos/excelsior-rotterdam.svg",
  "Toulouse FC":"/club-logos/toulouse-fc.svg",
  "Le Mans UC 72":"/club-logos/le-mans-fc.svg",
  "Como 1907":"/club-logos/como-1907.svg",
  "Feyenoord":"/club-logos/feyenoord.svg",
  "FC Porto":"/club-logos/fc-porto.svg",
  "Portsmouth":"/club-logos/portsmouth.svg",
  "Olympique Lyonnais (F)":"https://upload.wikimedia.org/wikipedia/en/c/c6/Olympique_Lyonnais.svg",
  "Chelsea LFC":"https://upload.wikimedia.org/wikipedia/en/c/cc/Chelsea_FC.svg",
  "SL Benfica (F)":"https://upload.wikimedia.org/wikipedia/en/a/a2/SL_Benfica_logo.svg",
  "FC Bayern München (F)":"https://upload.wikimedia.org/wikipedia/commons/1/1f/FC_Bayern_M%C3%BCnchen_logo_%282017%29.svg",
  "1. FC Köln":"https://assets.football-logos.cc/logos/germany/700x700/koln.455c33da.png",
  "TSG 1899 Hoffenheim":"https://assets.football-logos.cc/logos/germany/700x700/hoffenheim.b7d2b115.png",
  "AC Fiorentina":"/club-logos/fiorentina.svg",
  "Frosinone":"https://assets.football-logos.cc/logos/italy/700x700/frosinone.c62d1243.png",
  "AC Milan":"/club-logos/ac-milan.svg",
  "Villarreal":"/club-logos/villarreal-cf.png?v=2",
  "Villarreal CF":"/club-logos/villarreal-cf.svg",
  "Villareal":"/club-logos/villarreal-cf.png?v=2",
  "Venezia FC":"/club-logos/venezia-fc.svg",
  "AS Monaco":"https://assets.football-logos.cc/logos/france/700x700/as-monaco.b63e9cff.png",
  "Olympique Marseille":"/club-logos/olympique-marseille.svg",
  "AZ Alkmaar":"/club-logos/az-alkmaar.svg",
  "Al-Ahli":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-ahli.9c18364c.png",
  "Al-Ahli SFC":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-ahli.9c18364c.png",
  "Al-Qadsiah FC":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-qadsiah.e7233df3.png",
  "Al-Hilal SFC":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-hilal.8048d91c.png",
  "Al-Ittihad":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-ittihad.31cfeda9.png",
  "Al-Nassr":"https://assets.football-logos.cc/logos/saudi-arabia/700x700/al-nassr.364981c5.png",
  "Atalanta":"/club-logos/atalanta.svg",
  "Bologna FC":"/club-logos/bologna-fc.svg",
  "Beşiktaş":"https://assets.football-logos.cc/logos/turkey/700x700/besiktas.c60ea853.png",
  "Borussia Dortmund":"https://assets.football-logos.cc/logos/germany/700x700/borussia-dortmund.c2e456ab.png",
  "Hamburger SV":"https://assets.football-logos.cc/logos/germany/700x700/hamburger-sv.761202ca.png",
  "Brighton":"https://assets.football-logos.cc/logos/england/700x700/brighton.0b088155.png",
  "Leeds United":"https://assets.football-logos.cc/logos/england/700x700/leeds-united.38e6a1e3.png",
  "Cagliari Calcio":"/club-logos/cagliari-calcio.svg",
  "Inter Milan":"/club-logos/inter-milan.svg",
  "Crystal Palace FC":"https://assets.football-logos.cc/logos/england/700x700/crystal-palace.85debfe9.png",
  "Manchester City":"https://assets.football-logos.cc/logos/england/700x700/manchester-city.73ad38e1.png",
  "Sunderland":"https://resources.premierleague.com/premierleague/badges/100/t56.png",
  "Elche CF":"https://assets.football-logos.cc/logos/spain/700x700/elche.991f1992.png",
  "Real Madrid":"/club-logos/real-madrid.svg",
  "RB Leipzig":"/club-logos/rb-leipzig.svg",
  "Shakhtar Donetsk":"/club-logos/shakhtar-donetsk.svg",
  "FC Arouca":"https://assets.football-logos.cc/logos/portugal/700x700/arouca.06d468a7.png",
  "FC Barcelona":"https://assets.football-logos.cc/logos/spain/700x700/barcelona.470254ee.png",
  "Juventus FC":"/club-logos/juventus-fc.svg",
  "Stade Rennais":"/club-logos/stade-rennais.svg",
  "AFC Bournemouth":"/club-logos/afc-bournemouth.svg",
  "Borussia Mönchengladbach":"/club-logos/borussia-monchengladbach.svg",
  "NEC Nijmegen":"https://assets.football-logos.cc/logos/netherlands/700x700/nec-nijmegen.0e3e1d60.png",
  "Real Betis Balompié":"/club-logos/real-betis.svg",
  "Getafe CF":"https://assets.football-logos.cc/logos/spain/700x700/getafe.666dc9cd.png",
  "FC Bayern München":"https://assets.football-logos.cc/logos/germany/700x700/bayern-munchen.90b9d770.png",
  "VfB Stuttgart":"/club-logos/vfb-stuttgart.svg",
  "FC Copenhagen":"https://assets.football-logos.cc/logos/denmark/700x700/copenhagen.3bf78938.png",
  "Sonderjyske":"https://assets.football-logos.cc/logos/denmark/700x700/sonderjyske.7ae0f76f.png",
  "FC Famalicão":"https://assets.football-logos.cc/logos/portugal/700x700/famalicao.7f6f8d77.png",
  "Gil Vicente FC":"https://assets.football-logos.cc/logos/portugal/700x700/gil-vicente.11411b19.png",
  "FC Utrecht":"/club-logos/fc-utrecht.svg",
  "PSV Eindhoven":"https://assets.football-logos.cc/logos/netherlands/700x700/psv.c5b68aa1.png",
  "FC Zurich":"https://assets.football-logos.cc/logos/switzerland/700x700/zurich.6793741b.png",
  "BSC Young Boys":"https://assets.football-logos.cc/logos/switzerland/700x700/young-boys.66617fc6.png",
  "Falkirk":"/club-logos/falkirk-fc.svg",
  "St Johnstone":"https://toppng.com/uploads/preview/st-johnstone-logo-png-11536002730bc9shkrlub.png",
  "Celtic FC":"/club-logos/celtic-fc.svg",
  "Rangers FC":"https://assets.football-logos.cc/logos/scotland/700x700/rangers.d9d63b89.png",
  "Galatasaray":"https://assets.football-logos.cc/logos/turkey/700x700/galatasaray.090f837e.png",
  "Konyaspor":"https://assets.football-logos.cc/logos/turkey/700x700/konyaspor.fab7f89c.png",
  "Grasshoppers":"https://assets.football-logos.cc/logos/switzerland/700x700/grasshoppers.3a5297cf.png",
  "FC St. Gallen":"https://assets.football-logos.cc/logos/switzerland/700x700/st-gallen.a8315cc8.png",
  "Ipswich Town":"https://assets.football-logos.cc/logos/england/700x700/ipswich.b79854fa.png",
  "Liverpool FC":"/club-logos/liverpool-fc.svg",
  "Nottingham Forest":"https://assets.football-logos.cc/logos/england/700x700/nottingham-forest.0594f24a.png",
  "Manchester United":"https://assets.football-logos.cc/logos/england/700x700/manchester-united.7e7044cd.png",
  "Stoke City":"https://resources.premierleague.com/premierleague/badges/100/t110.png",
  "Sheffield United":"/club-logos/sheffield-united.svg",
  "Marítimo":"https://assets.football-logos.cc/logos/portugal/700x700/maritimo.9143b3fc.png",
  "SL Benfica":"/club-logos/sl-benfica.svg",
  "Middlesbrough FC":"https://assets.football-logos.cc/logos/england/700x700/middlesbrough.8e803a82.png",
  "Millwall FC":"/club-logos/millwall-fc.svg",
  "Paris Saint-Germain":"/club-logos/paris-saint-germain.svg",
  "RSC Anderlecht":"https://assets.football-logos.cc/logos/belgium/700x700/anderlecht.6c79b99b.png",
  "KRC Genk":"https://assets.football-logos.cc/logos/belgium/700x700/genk.c1ec310d.png",
  "KV Kortrijk":"https://assets.football-logos.cc/logos/belgium/700x700/kortrijk.4bdae7b4.png",
  "SC Heerenveen":"/club-logos/sc-heerenveen.svg",
  "SC Telstar":"https://assets.football-logos.cc/logos/netherlands/700x700/telstar.e0e3c673.png",
  "AFC Ajax":"https://assets.football-logos.cc/logos/netherlands/700x700/ajax.c59b8b0d.png",
  "GD Estoril Praia":"https://assets.football-logos.cc/logos/portugal/700x700/estoril.a2b7ee22.png",
  "SS Lazio":"https://assets.football-logos.cc/logos/italy/700x700/lazio.0926bd10.png",
  "Lazio":"https://assets.football-logos.cc/logos/italy/700x700/lazio.0926bd10.png",
  "Genoa CFC":"/club-logos/genoa-cfc.svg",
  "Torino FC":"/club-logos/torino-fc.svg",
  "AS Roma":"/club-logos/as-roma.svg",
  "US Sassuolo Calcio":"https://assets.football-logos.cc/logos/italy/700x700/sassuolo.9531e689.png",
  "Udinese Calcio":"https://assets.football-logos.cc/logos/italy/700x700/udinese.dc92d43c.png",
  "Udinese":"https://assets.football-logos.cc/logos/italy/700x700/udinese.dc92d43c.png",
  "US Lecce":"https://toppng.com/uploads/preview/us-lecce-1908-vector-logo-115737268299es9ikw80h.png",
  "Valence CF":"https://assets.football-logos.cc/logos/spain/700x700/valencia.b55bb96d.png",
  "Volos NFC":"https://assets.football-logos.cc/logos/greece/700x700/volos.7e3d3c2a.png",
  "Olympiacos":"https://assets.football-logos.cc/logos/greece/700x700/olympiacos.1cb90996.png",
  "Brentford FC":"https://resources.premierleague.com/premierleague/badges/100/t94.png",
  "Chelsea FC":"https://resources.premierleague.com/premierleague/badges/100/t8.png",
  "SpVgg Greuther Fürth":"https://commons.wikimedia.org/wiki/Special:FilePath/SpVgg_Greuther_F%C3%BCrth_logo.svg",
  "1. FC Magdeburg":"https://commons.wikimedia.org/wiki/Special:FilePath/1._FC_Magdeburg_Logo.svg",
  "CA Lanús":"https://w7.pngwing.com/pngs/237/503/png-transparent-club-atletico-lanus-superliga-argentina-de-futbol-logo-football-text-logo-sports.png",
  "Estudiantes de La Plata":"https://www.vhv.rs/dpng/d/609-6098279_estudiantes-de-la-plata-logo-vector-logo-estudiantes.png",
  "Botafogo":"https://commons.wikimedia.org/wiki/Special:FilePath/Botafogo%20de%20Futebol%20e%20Regatas%20logo.svg",
  "Vasco da Gama":"https://www.futbox.com/img/v1/726/cc3/b58/687/937b4674a11d4ec6e293_zoom.png",
  "FC Augsburg":"/club-logos/fc-augsburg.svg",
  "SC Freiburg":"/club-logos/sc-freiburg.svg",
  "FC Schalke 04":"/club-logos/fc-schalke-04.svg",
  "Vitória Guimarães":"/club-logos/vitoria-guimaraes.svg",
  "Parme":"https://cdn.prod.website-files.com/68f550992570ca0322737dc2/68f591c871c3891858936f5c_parma-footballlogos-org.png",
  "Arsenal":"https://resources.premierleague.com/premierleague/badges/100/t3.png",
  "Levante UD":"/club-logos/levante-ud.svg",
  "Sevilla FC":"/club-logos/sevilla-fc.svg",
  "Coventry City":"https://commons.wikimedia.org/wiki/Special:FilePath/Coventry%20City%20FC%20logo.svg",
  "Newcastle United":"https://resources.premierleague.com/premierleague/badges/100/t4.png",
  "Birmingham City":"/club-logos/birmingham-city.svg",
  "Preston North End":"/club-logos/preston-north-end.svg",
  "Viking FK":"https://commons.wikimedia.org/wiki/Special:FilePath/Viking%20FK%20logo.svg",
};
// Écussons absents ou dont le fichier local manquait : banque libre football-logos.cc (hotlink, repli sur le drapeau si l'image ne charge pas).
Object.assign(teamLogos, {
  "SSC Napoli": "https://assets.football-logos.cc/logos/italy/512x512/napoli.cbf9f0a6.png",
  "West Ham United": "https://assets.football-logos.cc/logos/england/512x512/west-ham.4d2a7059.png",
  "Zulte Waregem": "https://assets.football-logos.cc/logos/belgium/512x512/zulte-waregem.fcf32549.png",
  "Al-Kholood": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-kholood.2a7655e0.png",
  "Al-Nassr": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-nassr.1de248ec.png",
  "Al-Ahli SFC": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-ahli.9f39d0c0.png",
  "Al-Fayha": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-fayha.f562bfb8.png",
  "Al-Hazem": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-hazem.f605867c.png",
  "Al-Ittihad FC": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-ittihad.5f9bf4f3.png",
  "Al-Khaleej": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-khaleej.4c2a4215.png",
  "Al-Hilal SFC": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/al-hilal.b6fdc2c0.png",
  "NEOM SC": "https://assets.football-logos.cc/logos/saudi-arabia/512x512/neom.b727e665.png",
  "Atlético Madrid": "https://assets.football-logos.cc/logos/spain/512x512/atletico-madrid.0e6714cc.png",
  "Bodø/Glimt": "https://assets.football-logos.cc/logos/norway/512x512/bodo-glimt.fe74dab6.png",
  "Club Brugge": "https://assets.football-logos.cc/logos/belgium/512x512/club-brugge.ad7d3798.png",
  "Deportivo Alavés": "https://assets.football-logos.cc/logos/spain/512x512/deportivo.3159aed6.png",
  "Erzurumspor": "https://assets.football-logos.cc/logos/turkey/512x512/erzurumspor.1de456f6.png",
  "Estoril Praia": "https://assets.football-logos.cc/logos/portugal/512x512/estoril.505ee106.png",
  "FC Midtjylland": "https://assets.football-logos.cc/logos/denmark/512x512/midtjylland.560464fe.png",
  "LOSC Lille": "https://assets.football-logos.cc/logos/france/512x512/lille.71772c6d.png",
  "Málaga CF": "https://assets.football-logos.cc/logos/spain/512x512/malaga.b2a849e1.png",
  "RC Lens": "https://assets.football-logos.cc/logos/france/512x512/rc-lens.5370d47c.png",
  "RC Strasbourg Alsace": "https://assets.football-logos.cc/logos/france/512x512/rc-strasbourg-alsace.58bd7116.png",
  "Rayo Vallecano": "https://assets.football-logos.cc/logos/spain/512x512/rayo-vallecano.81658ded.png",
  "Slovan Bratislava": "https://assets.football-logos.cc/logos/slovakia/512x512/s-bratislava.7ff3b71c.png",
  "Sparta Rotterdam": "https://assets.football-logos.cc/logos/netherlands/512x512/sparta-rotterdam.fa160998.png",
  "Willem II": "https://assets.football-logos.cc/logos/netherlands/512x512/willem-ii.69e1279d.png",
  "Sevilla FC": "https://assets.football-logos.cc/logos/spain/512x512/sevilla.19d97463.png",
  "FC Augsburg": "https://assets.football-logos.cc/logos/germany/512x512/augsburg.75361590.png",
  "SC Freiburg": "https://assets.football-logos.cc/logos/germany/512x512/freiburg.40e62d41.png",
  "FC Schalke 04": "https://assets.football-logos.cc/logos/germany/512x512/schalke-04.54ee2b84.png",
  "Vitória Guimarães": "https://assets.football-logos.cc/logos/portugal/512x512/vitoria-de-guimaraes.eaa63361.png",
  "Birmingham City": "https://assets.football-logos.cc/logos/england/512x512/birmingham.01ee7d16.png",
  "Preston North End": "https://assets.football-logos.cc/logos/england/512x512/preston-north-end.38d5b86b.png",
  "Villarreal": "https://assets.football-logos.cc/logos/spain/512x512/villarreal.dca647c8.png",
  "Villareal": "https://assets.football-logos.cc/logos/spain/512x512/villarreal.dca647c8.png",
  "Villarreal CF": "https://assets.football-logos.cc/logos/spain/512x512/villarreal.dca647c8.png",
  "Valence CF": "https://assets.football-logos.cc/logos/spain/512x512/valencia.e7b59fb6.png",
  "Olympiacos": "https://assets.football-logos.cc/logos/greece/512x512/olympiacos.d38a410a.png",
});
for (const [team, url] of Object.entries(teamLogos)) {
  if (/^https:\/\//.test(url)) teamLogos[team] = `/api/logo?u=${encodeURIComponent(url)}`;
}

const volleyTeamCountryCodes: Record<string, string> = {
  "Karlovarsko": "cz",
  "Dukla Liberec": "cz",
  "Frýdek-Místek (F)": "cz",
  "České Budějovice (F)": "cz",
  "Lublin": "pl",
  "Trefl Gdańsk": "pl",
  "Tourcoing": "fr",
  "Narbonne": "fr",
  "Padova (F)": "it",
  "Casalmaggiore (F)": "it",
  "Anioły Toruń": "pl",
  "Anioly Torun": "pl",
  "KPS Płock": "pl",
  "KPS Plock": "pl",
  "Kangasala": "fi",
  "Radom": "pl",
  "Wrocław": "pl",
};
const clubCountryCodes: Record<string, string> = {
  "Al-Diriyah":"sa", "Al-Fayha":"sa", "Al-Hazem":"sa", "Al-Ittihad FC":"sa", "Al-Khaleej":"sa", "NEOM SC":"sa",
  "Başakşehir":"tr", "Erzurumspor":"tr", "Estoril Praia":"pt", "Rayo Vallecano":"es",
  "SC Paderborn":"de", "SV Elversberg":"de", "Sparta Rotterdam":"nl", "Willem II":"nl",
  "SpVgg Greuther Fürth":"de", "1. FC Magdeburg":"de",
  "Anioły Toruń":"pl", "Anioly Torun":"pl", "KPS Płock":"pl", "KPS Plock":"pl", "Kangasala":"fi",
  "Levante UD":"es", "Sevilla FC":"es", "Torino FC":"it", "Udinese Calcio":"it",
  "Coventry City":"gb-eng", "Newcastle United":"gb-eng", "Birmingham City":"gb-eng", "Preston North End":"gb-eng", "Viking FK":"no",
};
function leagueCountryCode(league?: string) {
  if (!league) return undefined;
  if (/Bundesliga/i.test(league)) return "de";
  if (/Pologne/i.test(league)) return "pl";
  if (/Finlande/i.test(league)) return "fi";
  if (/Liga Portugal/i.test(league)) return "pt";
  if (/Premier|Championship/i.test(league)) return "gb-eng";
  if (/Serie A|Coppa Italia/i.test(league)) return "it";
  if (/La Liga/i.test(league)) return "es";
  if (/Eredivisie/i.test(league)) return "nl";
  if (/Ligue 1/i.test(league)) return "fr";
  if (/Süper Lig/i.test(league)) return "tr";
  if (/Saudi/i.test(league)) return "sa";
  if (/Jupiler/i.test(league)) return "be";
  return undefined;
}
const blankSelection = (): DraftSelection => ({ sport: "Football", league: "Toutes", eventName: "", teamChoice: "Les deux", marketType: "Buts équipe", direction: "Plus de", line: "1.5", selectionLabel: "", odds: "", referee: "", refereeRate: "", rationale: "" });
const isCardMarket = (market: string) => /carton/i.test(market);

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value + "T12:00:00"));
}
function formatOdds(value: number) { return Number(value).toFixed(2).replace(".", ","); }
function formatPerformanceMoney(value: number) { return new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value); }
function formatMoney(value: number) { return new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value); }
function nextSeriesLetter(value: string) {
  const chars = value.toUpperCase().split("");
  for (let index = chars.length - 1; index >= 0; index--) {
    if (chars[index] !== "Z") { chars[index] = String.fromCharCode(chars[index].charCodeAt(0) + 1); return chars.join(""); }
    chars[index] = "A";
  }
  return `A${chars.join("")}`;
}
function suggestedSeriesTitle(tickets: Ticket[]) {
  const latest = tickets.find((ticket) => /^Combiné [A-Z]+\d+$/i.test(ticket.title));
  const match = latest?.title.match(/^Combiné ([A-Z]+)(\d+)$/i);
  if (!latest || !match) return "Combiné A1";
  return latest.status === "lost" ? `Combiné ${nextSeriesLetter(match[1])}1` : `Combiné ${match[1].toUpperCase()}${Number(match[2]) + 1}`;
}
function statMarketLabel(marketType: string, direction?: string, line?: number) {
  const formattedLine = typeof line === "number" ? String(line).replace(".", ",") : "";
  if (/but/i.test(marketType) && formattedLine) return `${direction === "Moins de" ? "−" : "+"}${formattedLine} buts`;
  if (/carton/i.test(marketType) && formattedLine) return `${direction === "Moins de" ? "−" : "+"}${formattedLine} cartons`;
  if (/set/i.test(marketType)) return "Handicap sets";
  return marketType;
}
function normalizedSport(sport: string) { return /^(?:Volley|Volleyball)$/i.test(sport) ? "Volleyball" : sport; }
const brazilSeriesNames: Record<string, string> = { A:"Adriano", B:"Bebeto", C:"Cafu", D:"Dida", E:"Edmílson", F:"Falcão", G:"Garrincha", H:"Hulk", I:"Ismaily", J:"Jairzinho", K:"Kaká", L:"Lúcio", M:"Marcelo", N:"Neymar", O:"Oscar", P:"Pelé", Q:"Quinho", R:"Rivaldo", S:"Sócrates", T:"Thiago Silva", U:"Uvini", V:"Vini Jr", W:"Willian", X:"Xandão", Y:"Yuri Alberto", Z:"Zico" };
// Nouvelle série (depuis le 07/12/2026) : joueurs italiens, une lettre par série, on passe à la lettre suivante au premier ticket perdu.
const ITALIAN_SERIES_START = "2026-12-07";
const italianSeriesNames: Record<string, string> = { A:"Albertini", B:"Baggio", C:"Cannavaro", D:"Del Piero", E:"El Shaarawy", F:"Facchetti", G:"Gattuso", H:"Hübner", I:"Inzaghi", J:"Jorginho", K:"Kean", L:"Lucarelli", M:"Maldini", N:"Nesta", O:"Orsolini", P:"Pirlo", Q:"Quagliarella", R:"Rossi", S:"Schillaci", T:"Totti", U:"Udogie", V:"Vieri", W:"Walter Zenga", Z:"Zola" };
const frenchSeriesNames: Record<string, string> = { A:"Anelka", B:"Benzema", C:"Cantona", D:"Desailly", E:"Evra", F:"Fontaine", G:"Griezmann", H:"Henry", I:"Ikoné", J:"Jallet", K:"Kanté", L:"Lizarazu", M:"Mbappé", N:"Nasri", O:"Olise", P:"Papin", R:"Ribéry", S:"Saliba", T:"Thuram", U:"Umtiti", V:"Varane", W:"Wahi", Y:"Yoro", Z:"Zidane" };
function displayTicketTitle(title: string, ticketDate?: string) {
  const match = title.match(/^(?:Combiné|Ticket série|Ticket)\s+([A-Z]+)(\d+)$/i);
  if (!match) return title;
  const letter = match[1].toUpperCase();
  const italian = !!ticketDate && ticketDate >= ITALIAN_SERIES_START;
  const player = letter.length === 1
    ? (italian ? italianSeriesNames[letter] : brazilSeriesNames[letter])
    : letter.length === 2 && letter[0] === "A"
      ? frenchSeriesNames[letter[1]]
      : undefined;
  return `${player || letter} ${match[2]}`;
}
function leagueFlag(league?: string) {
  if (!league) return "🌐";
  if (/Europe/i.test(league)) return "🇪🇺";
  if (/Bundesliga/i.test(league)) return "🇩🇪";
  if (/Serie A/i.test(league)) return "🇮🇹";
  if (/Premier|Championship/i.test(league)) return "🇬🇧";
  if (/Liga Portugal/i.test(league)) return "🇵🇹";
  if (/La Liga/i.test(league)) return "🇪🇸";
  if (/Eredivisie/i.test(league)) return "🇳🇱";
  if (/Ligue 1/i.test(league)) return "🇫🇷";
  if (/Süper Lig/i.test(league)) return "🇹🇷";
  if (/Jupiler/i.test(league)) return "🇧🇪";
  if (/Saudi/i.test(league)) return "🇸🇦";
  if (/grecque/i.test(league)) return "🇬🇷";
  return "🌐";
}
function selectionOutcome(selection: Selection) {
  if (isCardMarket(selection.market_type)) {
    const cardCount = selection.score?.match(/(?:·|avec|total(?: de)?)\s*(\d+)\s*cartons?/i)?.[1]
      ?? selection.rationale?.match(/(?:reçu|atteint|avec|produit|distribué|eu|total(?: de)?)\s*(\d+)\s*cartons?/i)?.[1]
      ?? selection.rationale?.match(/(\d+)\s*cartons?/i)?.[1];
    if (cardCount) return `${cardCount} carton${cardCount === "1" ? "" : "s"}`;
  }
  return selection.score || (selection.status === "won" ? "Validé" : selection.status === "lost" ? "Non validé" : "En attente");
}
function isPlayerSelection(selection: Selection) {
  return /joueur|buteur|tirs?|passes?|points joueur/i.test(`${selection.market_type} ${selection.selection_label}`);
}
function teamsFromSelection(selection: Selection) {
  const teams = selection.event_name.split(/\s+[–-]\s+/).map((team) => team.trim()).filter(Boolean);
  return teams.length ? teams : [selection.event_name];
}
function ClubLogo({ team, countryCode }: { team: string; countryCode?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = team.split(/\s+/).map((word) => word[0]).join("").slice(0, 3);
  if (failed) return <span className="team-crest-fallback" title={team}>{initials}</span>;
  return <span className={`team-logo-wrap ${/Juventus/i.test(team) ? "logo-white-backdrop" : ""}`}><img src={teamLogos[team] ?? `/api/crest?team=${encodeURIComponent(team)}`} alt={`Écusson ${team}`} title={team} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} /></span>;
}
function TeamLogos({ selection, compact = false }: { selection: Selection; compact?: boolean }) {
  const teams = teamsFromSelection(selection).slice(0, 2);
  const isVolley = selection.sport === "Volley" || selection.sport === "Volleyball";
  if (isVolley) {
    const nationalCodes = teams.map((team) => {
      const normalizedTeam = team.replace(/\s+\((?:F|H)\)$/i, "").trim();
      return nationalTeamCodes[normalizedTeam];
    });
    if (nationalCodes.every(Boolean)) {
      return <span className={`team-logos national-flags ${teams.length > 1 ? "paired" : "volley-country"}`} aria-label={`Drapeaux ${teams.join(" et ")}`}>
        {teams.map((team, index) => <img className="country-flag-direct" key={team} src={`/flags/${nationalCodes[index]}.svg`} alt={`Drapeau ${team}`} title={team} />)}
      </span>;
    }
    const countryCode = teams.map((team) => volleyTeamCountryCodes[team] || clubCountryCodes[team]).find(Boolean) || leagueCountryCode(selection.league);
    return <span className="team-logos volley-country" aria-label={countryCode ? `Drapeau du championnat · ${teams.join(" – ")}` : `Volleyball · ${teams.join(" – ")}`}>
      {countryCode ? <img className="country-flag-direct" src={`/flags/${countryCode}.svg`} alt="Drapeau du championnat" title={teams.join(" – ")} /> : <span className="team-crest-fallback country-crest" title={teams.join(" – ")}><Volleyball size={compact ? 19 : 21} /></span>}
    </span>;
  }
  const competitionCountry = leagueCountryCode(selection.league);
  const forceCompetitionFlag = /SpVgg Greuther Fürth\s+[–-]\s+1\. FC Magdeburg/i.test(selection.event_name);
  if (forceCompetitionFlag) return <span className="team-logos volley-country" aria-label="Drapeau du championnat allemand"><img className="country-flag-direct" src="/flags/de.svg" alt="Drapeau allemand" title="2. Bundesliga" /></span>;
  return <span className={`team-logos ${teams.length > 1 ? "paired" : ""}`} aria-label={`Écussons ${teams.join(" et ")} · source ${footballLogoSource}`}>
    {teams.map((team) => {
      const normalizedTeam = team.replace(/\s+\((?:F|H)\)$/i, "").trim();
      const countryCode = nationalTeamCodes[normalizedTeam];
      return countryCode
      ? <img className="country-flag-direct" key={team} src={`/flags/${countryCode}.svg`} alt={`Drapeau ${team}`} title={team} />
      : teamLogos[team]
      ? <ClubLogo key={team} team={team} countryCode={clubCountryCodes[team] || competitionCountry} />
      : <span className="team-crest-fallback" key={team} title={team}>{team.split(/\s+/).map((word) => word[0]).join("").slice(0, 3)}</span>})}
  </span>;
}
function parseCsv(text: string): CalendarMatch[] {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const headers = lines.shift()!.split(",");
  return lines.map((line) => {
    const values = line.split(",");
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""])) as unknown as CalendarMatch;
  });
}
export default function MatchLensApp({ displayName, isAdmin }: { displayName: string; isAdmin: boolean }) {
  const [view, setView] = useState("dashboard");
  const [mobileNav, setMobileNav] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [matches, setMatches] = useState<CalendarMatch[]>([]);
  const [date, setDate] = useState("2026-09-02");
  const [drafts, setDrafts] = useState<DraftSelection[]>([blankSelection()]);
  const [saving, setSaving] = useState(false);
  const [statDimension, setStatDimension] = useState("Marché");
  const [statFilter, setStatFilter] = useState("Tous les paris");
  const [historyMonth, setHistoryMonth] = useState("2026-09");
  const [historyDate, setHistoryDate] = useState<string | null>(null);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });
  const [extraNoBet, setExtraNoBet] = useState<Array<{ date: string; reason: string }>>([]);
  const [historyChartMode, setHistoryChartMode] = useState<"evolution" | "monthly">("evolution");

  const loadNoBet = async () => {
    const response = await fetch("/api/no-bet", { cache: "no-store" });
    if (response.ok) setExtraNoBet(await response.json());
  };
  const declareNoBet = async () => {
    await fetch("/api/no-bet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: today }) });
    await loadNoBet();
  };
  const setTicketMethod = async (ticketId: number, method: string) => {
    await fetch(`/api/tickets/${ticketId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ method }) });
    await loadTickets();
  };
  const loadTickets = async () => {
    setLoading(true);
    const response = await fetch("/api/tickets", { cache: "no-store" });
    if (response.ok) {
      const loaded: Ticket[] = await response.json();
      setTickets(loaded.sort((a, b) => b.ticket_date.localeCompare(a.ticket_date) || b.id - a.id));
    }
    setLoading(false);
  };
  useEffect(() => {
    loadTickets();
    loadNoBet();
    fetch("/data/football-calendars-2026-2027.csv").then((r) => r.text()).then((text) => setMatches(parseCsv(text)));
    const refreshTickets = () => { if (document.visibilityState === "visible") loadTickets(); };
    window.addEventListener("focus", refreshTickets);
    document.addEventListener("visibilitychange", refreshTickets);
    return () => {
      window.removeEventListener("focus", refreshTickets);
      document.removeEventListener("visibilitychange", refreshTickets);
    };
  }, []);

  const statTickets = useMemo(() => tickets.filter((ticket) => ticket.method !== "off_method" && !EXCLUDED_STAT_MONTHS.some((month) => ticket.ticket_date.startsWith(month))), [tickets]);
  const offMethod = useMemo(() => { const closed = tickets.filter((ticket) => ticket.method === "off_method" && (ticket.status === "won" || ticket.status === "lost")); return { count: closed.length, wins: closed.filter((ticket) => ticket.status === "won").length, net: closed.reduce((sum, ticket) => sum + (ticket.status === "won" ? (Number(ticket.total_odds) - 1) * 50 : -50), 0) }; }, [tickets]);
  const allNoBetDays = useMemo(() => [...noBetDays, ...extraNoBet.filter((entry) => !noBetDays.some((fixed) => fixed.date === entry.date))], [extraNoBet]);
  const settled = recentSettledTickets(statTickets, statTickets.length);
  const latestResults = settled.slice(0, 2);
  const monthlyBenefits = useMemo(() => monthlyProfitData(statTickets), [statTickets]);
  const won = settled.filter((ticket) => ticket.status === "won").length;
  const success = settled.length ? Math.round((won / settled.length) * 100) : 0;
  const completedRuns = settled.reduce((runs, ticket) => {
    if (ticket.status === "won") runs[runs.length - 1]++;
    else if (runs[runs.length - 1] > 0) runs.push(0);
    return runs;
  }, [0]);
  const visibleWinStreak = Math.max(...completedRuns);
  const completedLossRuns = settled.reduce((runs, ticket) => {
    if (ticket.status === "lost") runs[runs.length - 1]++;
    else if (runs[runs.length - 1] > 0) runs.push(0);
    return runs;
  }, [0]);
  const maxLossStreak = Math.max(...completedLossRuns);
  let currentLossStreak = 0;
  for (const ticket of settled) {
    if (ticket.status !== "lost") break;
    currentLossStreak++;
  }
  let currentWinStreak = 0;
  for (const ticket of settled) {
    if (ticket.status !== "won") break;
    currentWinStreak++;
  }
  const ticketUnits = settled.reduce((total, ticket) => total + (ticket.status === "won" ? Number(ticket.total_odds) - 1 : -1), 0);
  const startingCapital = 150;
  const performance = ticketPerformance(statTickets);
  const settledStake = performance.stake;
  const realizedNet = performance.net;
  const realizedRoi = performance.roi;
  const byTicketSize = performance.bySize;
  const fixedStake = 50;
  const projectedCapital = startingCapital + ticketUnits * fixedStake;
  const theoreticalProfit = projectedCapital - startingCapital;
  const monthlySettled = tickets.filter((ticket) => ticket.ticket_date.startsWith(historyMonth) && (ticket.status === "won" || ticket.status === "lost"));
  const monthlyProfit = monthlySettled.reduce((total, ticket) => total + (ticket.status === "won" ? (Number(ticket.total_odds) - 1) * fixedStake : -fixedStake), 0);
  const monthlyWon = monthlySettled.filter((ticket) => ticket.status === "won").length;
  const monthlyLabel = new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${historyMonth}-01T12:00:00Z`));
  const profitEvolution = useMemo(() => {
    let profit = 0;
    const chronological = statTickets.filter((ticket) => ticket.status === "won" || ticket.status === "lost").slice().sort((a, b) => a.ticket_date.localeCompare(b.ticket_date) || a.id - b.id);
    return [{ label: "Départ", ticket: "Départ", date: "28/08", profit }].concat(chronological.map((ticket) => {
      profit += ticket.status === "won" ? (Number(ticket.total_odds) - 1) * fixedStake : -fixedStake;
      return { label: displayTicketTitle(ticket.title, ticket.ticket_date), ticket: displayTicketTitle(ticket.title, ticket.ticket_date), date: ticket.ticket_date.slice(5).split("-").reverse().join("/"), profit: Number(profit.toFixed(2)) };
    }));
  }, [statTickets]);
  const recentSettled = settled.slice(0, 10);
  const recentSuccess = recentSettled.length ? Math.round(recentSettled.filter((ticket) => ticket.status === "won").length / recentSettled.length * 100) : 0;
  const nextTicketTitle = suggestedSeriesTitle(tickets);
  const current = tickets.find((ticket) => ticket.status === "pending" && ticket.ticket_date === today);
  const stalePending = tickets.filter((ticket) => ticket.status === "pending" && ticket.ticket_date < today);
  const noBetToday = allNoBetDays.some((entry) => entry.date === today);
  const allMarkets = useMemo(() => statTickets.flatMap((t) => t.selections.flatMap((s) => s.builder_components?.length ? s.builder_components.map((c) => ({ sport: normalizedSport(s.sport), market: c.marketType, status: s.status, odds: s.odds })) : [{ sport: normalizedSport(s.sport), market: s.market_type, status: s.status, odds: s.odds }])).filter((row) => row.status === "won" || row.status === "lost"), [statTickets]);
  const marketStats = useMemo(() => Object.values(allMarkets.reduce((acc, row) => {
    const key = `${row.sport}::${row.market}`;
    acc[key] ??= { sport: row.sport, market: row.market, played: 0, won: 0, odds: 0 };
    acc[key].played++; acc[key].won += row.status === "won" ? 1 : 0; acc[key].odds += row.odds;
    return acc;
  }, {} as Record<string, { sport: string; market: string; played: number; won: number; odds: number }>)).sort((a, b) => b.played - a.played), [allMarkets]);
  const settledSelections = useMemo(() => statTickets.flatMap((ticket) => ticket.selections).filter((selection) => selection.status === "won" || selection.status === "lost"), [statTickets]);
  const granularStats = useMemo(() => statTickets.flatMap((ticket) => ticket.selections.flatMap((selection) => {
    const rows = selection.builder_components?.length
      ? selection.builder_components.map((component) => ({ label: `${normalizedSport(selection.sport)} · ${statMarketLabel(component.marketType, component.direction, component.line)}`, status: selection.status }))
      : [{ label: `${normalizedSport(selection.sport)} · ${statMarketLabel(selection.market_type, selection.direction, selection.line)}`, status: selection.status }];
    return rows.filter((row) => row.status === "won" || row.status === "lost");
  })), [statTickets]);
  const leagueRows = useMemo(() => settledSelections.map((selection) => ({ label: selection.league || "Ligue non renseignée", status: selection.status })), [settledSelections]);
  const clubRows = useMemo(() => settledSelections.flatMap((selection) => teamsFromSelection(selection).map((club) => ({ label: club, status: selection.status }))), [settledSelections]);
  const dimensionRows = statDimension === "Ligue" ? leagueRows : statDimension === "Club" ? clubRows : granularStats;
  const statOptions = useMemo(() => ["Tous les paris", ...Array.from(new Set(dimensionRows.map((row) => row.label))).sort((a, b) => a.localeCompare(b, "fr"))], [dimensionRows]);
  const filteredStats = statFilter === "Tous les paris" ? dimensionRows : dimensionRows.filter((row) => row.label === statFilter);
  const filteredWon = filteredStats.filter((row) => row.status === "won").length;
  const filteredLost = filteredStats.filter((row) => row.status === "lost").length;
  const filteredSuccess = filteredStats.length ? Math.round(filteredWon / filteredStats.length * 100) : 0;
  const pieData = [{ name: "Gagnés", value: filteredWon, color: "#58c989" }, { name: "Perdus", value: filteredLost, color: "#df6268" }];
  const draftTotal = drafts.reduce((acc, item) => acc * (Number(item.odds.replace(",", ".")) || 1), 1);
  const incompleteCardDetails = drafts.some((draft) => isCardMarket(draft.marketType) && (!draft.referee.trim() || !draft.refereeRate.trim()));
  const dayMatches = useMemo(() => matches.filter((m) => m.date === date), [matches, date]);
  const lostSelections = useMemo(() => tickets.flatMap((ticket) => ticket.selections.filter((selection) => selection.status === "lost").map((selection) => ({ ...selection, ticketTitle: ticket.title, ticketDate: ticket.ticket_date }))).sort((a, b) => a.ticketDate.localeCompare(b.ticketDate) || a.id - b.id), [tickets]);
  const historyMonths = useMemo(() => Array.from(new Set(tickets.map((ticket) => ticket.ticket_date.slice(0, 7)))).sort().reverse(), [tickets]);
  const visibleHistoryTickets = useMemo(() => tickets.filter((ticket) => ticket.ticket_date.startsWith(historyMonth) && (!historyDate || ticket.ticket_date === historyDate)), [tickets, historyMonth, historyDate]);
  const visibleHistoryDates = useMemo(() => Array.from(new Set([
    ...visibleHistoryTickets.map((ticket) => ticket.ticket_date),
    ...allNoBetDays.filter((entry) => entry.date.startsWith(historyMonth) && (!historyDate || entry.date === historyDate)).map((entry) => entry.date),
  ])).sort().reverse(), [visibleHistoryTickets, historyMonth, historyDate]);
  const historyCalendar = useMemo(() => {
    const [year, month] = historyMonth.split("-").map(Number);
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    return [...Array(leading).fill(null), ...Array.from({ length: days }, (_, index) => `${historyMonth}-${String(index + 1).padStart(2, "0")}`)];
  }, [historyMonth]);

  const updateDraft = (index: number, key: keyof DraftSelection, value: string) => setDrafts((items) => items.map((item, i) => i === index ? { ...item, [key]: value, ...(key === "sport" ? { marketType: value === "Volleyball" ? "Handicap sets" : value === "Basketball" ? "Vainqueur du match" : "Buts équipe", league: "Toutes", eventName: "" } : {}) } : item));
  const submitTicket = async () => {
    if (drafts.some((d) => !d.eventName || !d.selectionLabel || !d.odds || !d.rationale.trim())) return;
    if (incompleteCardDetails) return;
    setSaving(true);
    const payload = { ticketDate: date, title: nextTicketTitle, status: "pending", source: "automatic-review", sport: new Set(drafts.map((d) => d.sport)).size > 1 ? "Multi-sports" : drafts[0].sport, selections: drafts.map((d) => ({ ...d, league: d.league === "Toutes" ? undefined : d.league, referee: isCardMarket(d.marketType) ? `${d.referee.trim()} · ${d.refereeRate.replace(".", ",")} cartons/match` : undefined, rationale: d.rationale.trim(), line: Number(d.line) || null, odds: Number(d.odds.replace(",", ".")), status: "pending" })) };
    const response = await fetch("/api/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    setSaving(false);
    if (response.ok) { setDrafts([blankSelection()]); await loadTickets(); setView("history"); }
  };
  const updateSelection = async (ticketId: number, selectionId: number, selectionStatus: string) => {
    await fetch(`/api/tickets/${ticketId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ selectionId, selectionStatus }) });
    await loadTickets();
  };
  const deleteTicket = async (ticketId: number) => {
    if (!confirm("Supprimer définitivement ce combiné ?")) return;
    await fetch(`/api/tickets/${ticketId}`, { method: "DELETE" });
    await loadTickets();
  };
  const openHistoryDate = (day: string) => {
    setHistoryDate(day);
    const ticket = tickets.find((item) => item.ticket_date === day);
    if (ticket) setExpanded(ticket.id);
    const targetId = ticket ? `history-ticket-${ticket.id}` : `no-bet-${day}`;
    window.setTimeout(() => document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };
  return (
    <main className="app-shell">
      <div className={`backdrop backdrop-${view}`} />
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand"><div className="brand-mark"><ScanSearch size={25} /></div><div><strong>MatchLens</strong><span>Data sportive</span></div></div>
        <nav>{nav.filter((item) => !item.adminOnly || isAdmin).map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setMobileNav(false); }}><item.icon size={19} /><span>{item.label}</span></button>)}</nav>
        <div className="privacy"><ShieldCheck size={18} /><div><strong>{isAdmin ? "Administrateur" : "Membre"}</strong><span>{displayName}</span></div></div>
        <a className="signout" href="/cdn-cgi/access/logout">Se déconnecter</a>
      </aside>
      {mobileNav && <button className="mobile-overlay" aria-label="Fermer le menu" onClick={() => setMobileNav(false)} />}

      <section className="main-panel">
        <header className="topbar">
          <button className="menu-button" aria-label="Ouvrir le menu" onClick={() => setMobileNav(true)}><Menu /></button>
          <div><h1>{nav.find((item) => item.id === view)?.label}</h1></div>
          <div className="live-pill"><span /> Données personnelles</div>
        </header>

        {view === "dashboard" && <div className="content dashboard">
          <section className="tracking-banner">
            <div className="tracking-capital"><span className="eyebrow">SUIVI DEPUIS AOÛT 2026</span><h2><em>{formatMoney(startingCapital)}</em> au départ</h2><p>Trois réserves de 50 €, avec une mise fixe de 50 € par combiné.</p><div className="capital-balance"><strong>{formatMoney(projectedCapital)} <small>capital théorique actuel</small></strong><strong className={theoreticalProfit >= 0 ? "positive" : "negative"}>{theoreticalProfit >= 0 ? "+" : ""}{formatMoney(theoreticalProfit)} <small>bénéfice théorique actuel</small></strong></div><small className="disclaimer">Projection fondée sur les résultats enregistrés. Les performances passées ne garantissent pas les résultats futurs.</small></div>
            <div className="tracking-metrics"><article><span>Série gagnante</span><strong>{currentWinStreak}</strong><small>record {visibleWinStreak}</small></article><article><span>Forme · 10 tickets</span><strong>{recentSuccess}%</strong><small>{recentSettled.length} terminés</small></article><article className={currentLossStreak >= 2 ? "alert" : ""}><span>Pertes consécutives</span><strong>{currentLossStreak}/2</strong><small>maximum {maxLossStreak}</small></article></div>
          </section>
          <section className="glass-card performance-dashboard" aria-label="Bilan des combinés enregistrés">
            <div className="section-head"><div><span className="eyebrow">BILAN DES TICKETS CLÔTURÉS</span><h3>Tableau de bord de performance</h3></div><button onClick={() => setView("stats")}>Statistiques détaillées</button></div>
            <div className="kpi-grid stats-kpi">
              <article><span>Résultat net théorique</span><strong className={realizedNet >= 0 ? "positive" : "negative"}>{realizedNet >= 0 ? "+" : ""}{formatPerformanceMoney(realizedNet)}</strong><small>{settled.length} tickets clôturés · 50 € par ticket</small></article>
              <article><span>ROI théorique</span><strong>{realizedRoi >= 0 ? "+" : ""}{realizedRoi.toFixed(1).replace(".", ",")}%</strong><small>Sur {formatPerformanceMoney(settledStake)} de mises supposées</small></article>
              <article><span>Objectif 5 victoires</span><strong>{currentWinStreak}/5</strong><progress className="streak-progress" max={5} value={Math.min(currentWinStreak, 5)} aria-label="Progression vers cinq victoires consécutives" /><small>Record enregistré : {visibleWinStreak}</small></article>
            </div>
            <div className="performance-table-scroll" role="region" aria-label="Comparaison des formats de combinés" tabIndex={0}><div className="stat-table performance-table"><div className="stat-row head"><span>Format</span><span>Tickets</span><span>Gagnés</span><span>Résultat net</span><span>Réussite</span></div>{byTicketSize.map((group) => <div className="stat-row" key={group.label}><span>{group.label}</span><span>{group.count}</span><span>{group.wins}</span><span className={group.net >= 0 ? "positive" : "negative"}>{group.net >= 0 ? "+" : ""}{formatPerformanceMoney(group.net)}</span><span>{group.count ? Math.round(group.wins / group.count * 100) : 0}%</span></div>)}</div></div>
            <small className="disclaimer">Calcul indicatif à mise fixe de 50 € et aux cotes enregistrées. Les tickets non publiés ou absents de la base ne sont pas comptabilisés. Une série gagnante ne démontre pas une valeur prédictive.</small>
            {offMethod.count > 0 && <small className="disclaimer off-method-note">Hors méthode (non compté ci-dessus) : {offMethod.count} ticket{offMethod.count > 1 ? "s" : ""} joué{offMethod.count > 1 ? "s" : ""}, {offMethod.wins} gagné{offMethod.wins > 1 ? "s" : ""}, résultat {offMethod.net >= 0 ? "+" : ""}{formatPerformanceMoney(offMethod.net)}.</small>}
          </section>
          {current && <section className="glass-card current-ticket">
            <div className="section-head"><div><span className="eyebrow"><Clock3 size={14} /> COMBINÉ DU JOUR</span><h3 className="ticket-name"><FileText size={19} />{displayTicketTitle(current.title, current.ticket_date)}</h3></div><strong className="odds">{formatOdds(current.total_odds)}</strong></div>
            <div className="selection-grid">{current.selections.map((s) => <article key={s.id}><TeamLogos selection={s} /><div><strong>{s.selection_label}</strong><span>{leagueFlag(s.league)} {s.event_name} · {s.league || "Ligue non renseignée"}</span>{isPlayerSelection(s) && <small className="referee-inline">Marché joueur</small>}{isCardMarket(s.market_type) && <small className="referee-inline">Arbitre : {s.referee || "à renseigner avec son ratio"}</small>}</div><b>{formatOdds(s.odds)}</b></article>)}</div>
          </section>}
          {!current && <section className="glass-card current-ticket no-current">
            <div className="section-head"><div><span className="eyebrow"><Clock3 size={14} /> COMBINÉ DU JOUR</span><h3 className="ticket-name">{noBetToday ? "Jour sans combiné" : "Aucun combiné validé aujourd’hui"}</h3></div></div>
            <p className="helper">{noBetToday ? "La méthode n’a rien validé aujourd’hui : ne pas jouer fait partie de la discipline." : "Quand un combiné est validé, il apparaît ici. Sinon, c’est un jour sans."}</p>
            {isAdmin && <div className="create-actions">{!noBetToday && <button className="secondary" onClick={declareNoBet}>Aujourd’hui je ne joue pas</button>}<button className="primary" onClick={() => setView("create")}>Ajouter un ticket</button></div>}
            {isAdmin && stalePending.length > 0 && <p className="capture-warning">⚠ {stalePending.length} ticket{stalePending.length > 1 ? "s" : ""} d’un jour précédent {stalePending.length > 1 ? "attendent" : "attend"} encore un résultat : valide-le{stalePending.length > 1 ? "s" : ""} dans Publication admin.</p>}
          </section>}
          <section className="recent-section"><div className="section-head"><div><span className="eyebrow">HISTORIQUE RÉCENT</span><h3>Les deux derniers résultats</h3></div><button onClick={() => setView("history")}>Tout voir</button></div><div className="recent-full-grid">{latestResults.map((ticket) => <article className="recent-full-card" key={ticket.id} onClick={() => { setExpanded(ticket.id); setView("history"); }}><header><div><span className={`ticket-status ${statusMeta[ticket.status]?.cls}`}>{statusMeta[ticket.status]?.label}</span><h3 className="ticket-name"><FileText size={18} />{displayTicketTitle(ticket.title, ticket.ticket_date)}</h3><small>{formatDate(ticket.ticket_date)}</small></div><strong>{formatOdds(ticket.total_odds)}</strong></header><div>{ticket.selections.map((s) => <div className="recent-selection" key={s.id}><TeamLogos selection={s} compact /><div><strong>{s.selection_label}</strong><small>{leagueFlag(s.league)} {s.event_name} · {s.league || "Ligue non renseignée"}</small>{isPlayerSelection(s) && <small className="referee-inline">Marché joueur</small>}{isCardMarket(s.market_type) && <small className="referee-inline">Arbitre : {s.referee || "à renseigner avec son ratio"}</small>}</div><b className={s.status}>{s.status === "won" ? "✓" : s.status === "lost" ? "×" : "—"}<small>{selectionOutcome(s)}</small></b></div>)}</div></article>)}</div>
          </section>
        </div>}

        {isAdmin && view === "create" && <div className="content">
          <a className="export-link" href="/api/export" download>⬇ Télécharger la sauvegarde complète (JSON)</a>
          <TicketCapture tickets={tickets as never} matches={matches} today={new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" })} onChanged={loadTickets} />
          <details className="glass-card create-card manual-create"><summary>Saisie manuelle avancée (avec analyse)</summary>
            <div className="section-head"><div><span className="eyebrow">VALIDATION ADMINISTRATEUR</span><h2>Combiné proposé automatiquement</h2><p className="helper">Relis les sélections et leur analyse, ajuste les cotes si nécessaire, puis publie-les dans l’interface membre.</p></div><div className="total-preview"><span>Cote totale</span><strong>{formatOdds(draftTotal)}</strong></div></div>
            <div className="ticket-fields admin-ticket-head"><div className="auto-ticket-name"><span>Nom automatique</span><strong>{displayTicketTitle(nextTicketTitle, new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" }))}</strong><small>Série A à Z : joueurs brésiliens. Après Z, série AA à AZ : joueurs français.</small></div><div className="auto-ticket-name"><span>Date automatique</span><strong>{formatDate(date)}</strong><small>Définie lors de la génération du combiné.</small></div></div>
            <div className="draft-list">{drafts.map((draft, index) => <article className="draft-selection" key={index}>
              <div className="draft-number">SÉLECTION {index + 1}</div><button className="remove" aria-label="Supprimer la sélection" onClick={() => setDrafts((items) => items.filter((_, i) => i !== index))} disabled={drafts.length === 1}><X size={17} /></button>
              <div className="form-grid">
                <label>Sport<select value={draft.sport} onChange={(e) => updateDraft(index, "sport", e.target.value)}><option>Football</option><option>Basketball</option><option>Volleyball</option></select></label>
                <label>Ligue<select value={draft.league} onChange={(e) => updateDraft(index, "league", e.target.value)}><option>Toutes</option>{Array.from(new Set(dayMatches.map((m) => m.league))).sort().map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Match{draft.sport === "Football" ? <select value={draft.eventName} onChange={(e) => updateDraft(index, "eventName", e.target.value)}><option value="">Choisir une affiche</option>{dayMatches.filter((m) => draft.league === "Toutes" || m.league === draft.league).map((m, i) => <option key={i} value={`${m.home_team} – ${m.away_team}`}>{countryFlags[m.country] ?? "🌐"} {m.home_team} – {m.away_team}</option>)}</select> : <input placeholder="Équipe A – Équipe B" value={draft.eventName} onChange={(e) => updateDraft(index, "eventName", e.target.value)} />}</label>
                <label>Sélection<select value={draft.teamChoice} onChange={(e) => updateDraft(index, "teamChoice", e.target.value)}><option>Équipe A</option><option>Équipe B</option><option>Les deux</option></select></label>
                <label>Marché<select value={draft.marketType} onChange={(e) => updateDraft(index, "marketType", e.target.value)}>{(draft.sport === "Volleyball" ? volleyMarkets : draft.sport === "Basketball" ? basketballMarkets : footballMarkets).map((m) => <option key={m}>{m}</option>)}</select></label>
                <label>Sens<select value={draft.direction} onChange={(e) => updateDraft(index, "direction", e.target.value)}><option>Plus de</option><option>Moins de</option><option>Pour</option></select></label>
                <label>Nombre<input inputMode="decimal" value={draft.line} onChange={(e) => updateDraft(index, "line", e.target.value)} /></label>
                <label>Cote<input inputMode="decimal" placeholder="1,50" value={draft.odds} onChange={(e) => updateDraft(index, "odds", e.target.value)} /></label>
                <label className="wide">Sélection exacte<input placeholder="Ex. Allemagne (F) +1,5 set" value={draft.selectionLabel} onChange={(e) => updateDraft(index, "selectionLabel", e.target.value)} /></label>
                {isCardMarket(draft.marketType) && <><label>Arbitre requis<input required placeholder="Nom de l’arbitre" value={draft.referee} onChange={(e) => updateDraft(index, "referee", e.target.value)} /></label><label>Moyenne requise<input required inputMode="decimal" placeholder="Ex. 4,80 cartons/match" value={draft.refereeRate} onChange={(e) => updateDraft(index, "refereeRate", e.target.value)} /></label><small className="referee-rule">Tout marché cartons doit être documenté avec l’arbitre et sa moyenne.</small></>}
                <label className="wide">Analyse obligatoire<textarea required placeholder="Pourquoi cette sélection a-t-elle été retenue ? Indique les statistiques, la forme, les risques et les sources utiles." value={draft.rationale} onChange={(e) => updateDraft(index, "rationale", e.target.value)} /></label>
              </div>
            </article>)}</div>
            <div className="create-actions"><button className="secondary" onClick={() => setDrafts((items) => [...items, blankSelection()])}><CirclePlus size={17} /> Ajouter une sélection</button><button className="primary" disabled={saving || incompleteCardDetails} title={incompleteCardDetails ? "Ajoutez l’arbitre et sa moyenne de cartons par match" : undefined} onClick={submitTicket}>{saving ? "Enregistrement…" : "Publier le combiné"}</button></div>
          </details>
        </div>}

        {view === "history" && <div className="content">
          <div className="history-title"><div><span className="eyebrow">BIBLIOTHÈQUE</span><h2>Historique des paris</h2></div>{isAdmin && <button className="primary" onClick={() => setView("create")}><CirclePlus size={17} /> Publier</button>}</div>
          {!loading && <section className="glass-card capital-chart-card"><div className="capital-chart-head"><div><span className="eyebrow">MISE FIXE · {formatMoney(fixedStake)}</span><h3>{historyChartMode === "evolution" ? "Évolution du bénéfice par combiné" : "Bénéfices nets mensuels"}</h3><p>{historyChartMode === "evolution" ? "La courbe part de 0 € : chaque victoire ajoute le gain net et chaque défaite retire la mise de 50 €." : "Chaque barre représente les gains nets moins les mises perdues du mois. Les paris en attente et annulés sont exclus."}</p><div className="history-chart-switch" role="group" aria-label="Affichage des bénéfices"><button type="button" aria-pressed={historyChartMode === "evolution"} onClick={() => setHistoryChartMode("evolution")}>Évolution</button><button type="button" aria-pressed={historyChartMode === "monthly"} onClick={() => setHistoryChartMode("monthly")}>Bénéfices mensuels</button></div></div><div className="capital-totals"><div className="capital-chart-total monthly"><span>Bénéfice net · {monthlyLabel}</span><strong>{monthlyProfit >= 0 ? "+" : ""}{formatMoney(monthlyProfit)}</strong><small className={monthlyProfit >= 0 ? "positive" : "negative"}>{monthlyWon} gagné{monthlyWon > 1 ? "s" : ""} sur {monthlySettled.length} combiné{monthlySettled.length > 1 ? "s" : ""}</small></div><div className="capital-chart-total"><span>Bénéfice actuel</span><strong>{theoreticalProfit >= 0 ? "+" : ""}{formatMoney(theoreticalProfit)}</strong><small className={theoreticalProfit >= 0 ? "positive" : "negative"}>depuis le 28 août 2026</small></div></div></div><div className="capital-chart"><ResponsiveContainer width="100%" height="100%">{historyChartMode === "evolution" ? <AreaChart data={profitEvolution} margin={{ top: 12, right: 12, left: 4, bottom: 8 }}><defs><linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#78c8ed" stopOpacity={0.42} /><stop offset="100%" stopColor="#78c8ed" stopOpacity={0.03} /></linearGradient></defs><CartesianGrid stroke="rgba(155,220,255,.09)" vertical={false} /><XAxis dataKey="ticket" tick={{ fill: "#9fb3bc", fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" /><YAxis tickFormatter={(value) => `${value} €`} tick={{ fill: "#9fb3bc", fontSize: 10 }} axisLine={false} tickLine={false} width={58} domain={["auto", "auto"]} /><ReferenceLine y={0} stroke="rgba(234,248,255,.45)" strokeDasharray="4 4" /><Tooltip formatter={(value) => [formatMoney(Number(value)), "Bénéfice cumulé"]} labelFormatter={(_, payload) => payload?.[0]?.payload ? `${payload[0].payload.label} · ${payload[0].payload.date}` : ""} contentStyle={{ background: "#06131b", border: "1px solid rgba(155,220,255,.25)", borderRadius: 10 }} /><Area type="monotone" dataKey="profit" stroke="#78c8ed" strokeWidth={3} fill="url(#profitFill)" activeDot={{ r: 5, fill: "#eaf8ff", stroke: "#78c8ed", strokeWidth: 2 }} /></AreaChart> : <BarChart data={monthlyBenefits} margin={{ top: 12, right: 12, left: 4, bottom: 8 }}><CartesianGrid stroke="rgba(155,220,255,.09)" vertical={false} /><XAxis dataKey="label" tick={{ fill: "#9fb3bc", fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tickFormatter={(value) => `${value} €`} tick={{ fill: "#9fb3bc", fontSize: 10 }} axisLine={false} tickLine={false} width={58} /><ReferenceLine y={0} stroke="rgba(234,248,255,.55)" /><Tooltip cursor={{ fill: "rgba(155,220,255,.07)" }} formatter={(value) => [formatMoney(Number(value)), "Bénéfice net du mois"]} labelFormatter={(_, payload) => payload?.[0]?.payload ? `${payload[0].payload.fullLabel} · ${payload[0].payload.count} combiné(s)` : ""} contentStyle={{ background: "#06131b", border: "1px solid rgba(155,220,255,.25)", borderRadius: 10 }} /><Bar dataKey="profit" maxBarSize={72} radius={[5, 5, 0, 0]}>{monthlyBenefits.map((month) => <Cell key={month.month} fill={month.profit >= 0 ? "#70d99c" : "#ff8589"} />)}</Bar></BarChart>}</ResponsiveContainer></div></section>}
          {!loading && <section className="glass-card history-calendar"><div className="calendar-toolbar"><div><CalendarDays size={19} /><strong>Choisir une date</strong></div><select aria-label="Mois de l’historique" value={historyMonth} onChange={(event) => { setHistoryMonth(event.target.value); setHistoryDate(null); }}>{historyMonths.map((month) => <option key={month} value={month}>{new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`))}</option>)}</select>{historyDate && <button onClick={() => setHistoryDate(null)}>Tout le mois</button>}</div><div className="calendar-weekdays">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{historyCalendar.map((day, index) => day ? <button key={day} className={`${historyDate === day ? "active" : ""} ${tickets.some((ticket) => ticket.ticket_date === day) ? "has-ticket" : ""} ${noBetDays.some((entry) => entry.date === day) ? "no-bet-day" : ""}`} onClick={() => openHistoryDate(day)}><span>{Number(day.slice(-2))}</span><span className="calendar-markers">{tickets.filter((ticket) => ticket.ticket_date === day).slice(0, 3).map((ticket) => <i key={ticket.id} className={statusMeta[ticket.status]?.cls} />)}{noBetDays.some((entry) => entry.date === day) && <i className="no-bet" title="NO BET" />}</span></button> : <span key={`empty-${index}`} />)}</div></section>}
          {loading ? <div className="glass-card empty">Chargement de l’historique…</div> : visibleHistoryDates.length ? <div className="history-list">{visibleHistoryDates.map((day) => <div className="history-day" key={day}>
            {allNoBetDays.filter((entry) => entry.date === day).map((entry) => <article id={`no-bet-${entry.date}`} className="glass-card no-bet-card" key={entry.date}><span className="no-bet-logo"><Ban size={24} /><strong>NO BET</strong></span><div><strong>Aucun combiné publié</strong><span>{formatDate(entry.date)} · {entry.reason}</span></div><small>Décision méthodologique · impact neutre sur les statistiques et le capital</small></article>)}
            {visibleHistoryTickets.filter((ticket) => ticket.ticket_date === day).map((ticket) => <article id={`history-ticket-${ticket.id}`} className="glass-card ticket-card" key={ticket.id}>
            <div className="ticket-summary-row"><button className="ticket-summary" onClick={() => setExpanded(expanded === ticket.id ? null : ticket.id)}>
              <span className={`ticket-status ${statusMeta[ticket.status]?.cls}`}>{statusMeta[ticket.status]?.label}</span>{ticket.method === "off_method" && <span className="method-badge">Hors méthode</span>}<div><strong className="ticket-name"><FileText size={17} />{displayTicketTitle(ticket.title, ticket.ticket_date)}</strong><span>{formatDate(ticket.ticket_date)}{ticket.ticket_time ? ` · ${ticket.ticket_time}` : ""} · {ticket.selections.length} sélections</span></div><div className="ticket-odds"><span>Cote</span><strong>{formatOdds(ticket.total_odds)}</strong></div><ChevronDown className={expanded === ticket.id ? "rotated" : ""} />
            </button>{isAdmin && <button className="ticket-delete" aria-label={`Supprimer ${ticket.title}`} title="Supprimer ce combiné" onClick={() => deleteTicket(ticket.id)}><Trash2 size={18} /></button>}</div>
            {expanded === ticket.id && <div className="ticket-detail">{ticket.selections.map((s) => <div className="history-selection" key={s.id}>
              <TeamLogos selection={s} /><div className="selection-copy"><strong>{s.selection_label}</strong><span>{s.event_name} · {s.league || "Ligue non renseignée"} · {s.market_type}</span>{s.referee && <small className="referee">Arbitre : {s.referee}</small>}{s.builder_components?.map((c, i) => <small key={i}>↳ {c.selectionLabel}</small>)}{s.rationale && <ul className="result-analysis">{s.rationale.split("\n").map((point, index) => <li key={index}>{point.replace(/^[•✓✕]\s*/, "")}</li>)}</ul>}</div><div className="score">{s.score ?? "—"}</div><b>{formatOdds(s.odds)}</b>
              {isAdmin ? <select aria-label="Statut de la sélection" value={s.status} onChange={(e) => updateSelection(ticket.id, s.id, e.target.value)}><option value="pending">En attente</option><option value="won">Gagné</option><option value="lost">Perdu</option><option value="void">Exclu</option></select> : <span className={`selection-result ${statusMeta[s.status]?.cls}`}>{s.status === "won" ? "✓" : s.status === "lost" ? "×" : "—"} {selectionOutcome(s)}</span>}
            </div>)}<div className="ticket-footer"><span>{ticket.external_id ? `ID : ${ticket.external_id}` : "Ajout manuel"}</span>{isAdmin && <button className="secondary" onClick={() => setTicketMethod(ticket.id, ticket.method === "off_method" ? "validated" : "off_method")}>{ticket.method === "off_method" ? "Remettre dans la méthode" : "Marquer hors méthode"}</button>}{isAdmin && <button className="danger-link" onClick={() => deleteTicket(ticket.id)}><Trash2 size={15} /> Supprimer</button>}</div></div>}
          </article>)}</div>)}</div> : <div className="glass-card empty">Aucun combiné pour cette date.</div>}
        </div>}

        {view === "stats" && <div className="content">
          <section className="kpi-grid stats-kpi"><article><span>Série actuelle</span><strong>{currentWinStreak}</strong><small>victoire{currentWinStreak > 1 ? "s" : ""} consécutive{currentWinStreak > 1 ? "s" : ""}</small></article><article><span>Record de victoires</span><strong>{visibleWinStreak}</strong><small>meilleure série historique</small></article><article className={currentLossStreak >= 2 ? "danger-kpi" : ""}><span>Pertes consécutives</span><strong>{currentLossStreak}/2</strong><small>{currentLossStreak >= 2 ? "Seuil atteint : pause obligatoire" : `Record : ${maxLossStreak} · limite : 2`}</small></article><article><span>Taux global</span><strong>{success}%</strong><small>{won} gagné{won > 1 ? "s" : ""} sur {settled.length}</small></article></section>
          <section className="glass-card success-chart-card">
            <div className="chart-copy"><span className="eyebrow">TAUX DE RÉUSSITE</span><h2>Paris gagnants</h2><p>Choisis un marché, une ligue ou un club. Le camembert affiche uniquement les paris terminés correspondant au filtre.</p><div className="chart-filters"><label>Analyser par<select value={statDimension} onChange={(event) => { setStatDimension(event.target.value); setStatFilter("Tous les paris"); }}><option>Marché</option><option>Ligue</option><option>Club</option></select></label><label>{statDimension}<select value={statFilter} onChange={(event) => setStatFilter(event.target.value)}>{statOptions.map((option) => <option key={option}>{option}</option>)}</select></label></div><div className="chart-legend"><span><i className="legend-won" />{filteredWon} gagné{filteredWon > 1 ? "s" : ""}</span><span><i className="legend-lost" />{filteredLost} perdu{filteredLost > 1 ? "s" : ""}</span></div></div>
            <div className="donut-wrap">{filteredStats.length ? <><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={pieData} dataKey="value" nameKey="name" innerRadius="67%" outerRadius="91%" paddingAngle={2} stroke="none">{pieData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie><Tooltip formatter={(value) => [`${value} pari${Number(value) > 1 ? "s" : ""}`, ""]} contentStyle={{ background: "#11100d", border: "1px solid rgba(236,196,105,.22)", borderRadius: 8 }} /></PieChart></ResponsiveContainer><div className="donut-center"><strong>{filteredSuccess}%</strong><span>de réussite</span></div></> : <div className="chart-empty">Pas encore de pari terminé pour ce filtre.</div>}</div>
          </section>
          <section className="glass-card stats-card"><div className="section-head"><div><span className="eyebrow">PAR SPORT ET MARCHÉ</span><h2>Performance détaillée</h2></div></div><div className="stat-table"><div className="stat-row head"><span>Sport</span><span>Marché</span><span>Paris</span><span>Réussite</span></div>{marketStats.map((m) => <div className="stat-row" key={`${m.sport}-${m.market}`}><strong>{m.sport}</strong><strong>{m.market}</strong><span>{m.played}</span>{m.played < 10 ? <span className="too-early">trop tôt</span> : <span><i style={{ width: `${Math.round(m.won / m.played * 100)}%` }} />{Math.round(m.won / m.played * 100)}%</span>}{m.played < 10 && <small className="sample-warning">Échantillon limité</small>}</div>)}</div><p className="stat-note">Les composants d’un Bet Builder restent séparés pour analyser précisément chaque marché. Les paris en attente et exclus ne sont pas comptés.</p></section>
        </div>}

        {view === "lessons" && <div className="content lessons-page">
          <div className="history-title"><div><span className="eyebrow">RETOUR D’EXPÉRIENCE</span><h2>Leçons des tickets perdus</h2></div><span className={`decision-badge ${currentLossStreak >= 2 ? "stop" : "ready"}`}>{currentLossStreak >= 2 ? "MISE RÉDUITE 3 JOURS" : "MÉTHODE ACTIVE"}</span></div>
          <LegReliability tickets={statTickets} />
          {isAdmin && <ShadowPicks />}
          <details className="lessons-fold"><summary>Leçons des tickets perdus ({lostSelections.length})</summary>
          <section className="lesson-summary"><article className="glass-card"><AlertTriangle size={24} /><div><span>Pertes à ne pas dépasser</span><strong>2 consécutives</strong><small>Au deuxième échec, la mise est réduite pendant 3 jours, puis la méthode reprend. Rien n’est bloqué.</small></div></article><article className="glass-card"><BookOpen size={24} /><div><span>Erreurs documentées</span><strong>{lostSelections.length}</strong><small>Chaque sélection perdue nourrit la prochaine analyse.</small></div></article></section>
          <section className="glass-card methodology-rule"><div className="methodology-rule-head"><span className="methodology-icon"><ShieldCheck size={22} /></span><div><span className="eyebrow">PROTOCOLE BUTS · LEÇON J2</span><h3>Un seuil plus bas ne suffit pas à créer une value</h3><p>Avant toute sélection sur les buts, le moteur doit valider ces contrôles dans l’ordre.</p></div></div><ol>{goalValidationSteps.map((step, index) => <li key={step}><span>{String(index + 1).padStart(2, "0")}</span><strong>{step}</strong></li>)}</ol><aside><AlertTriangle size={18} /><p>Les anciens face-à-face très prolifiques sont seulement un indice secondaire. Ils ne doivent jamais déclencher le pari ni remplacer l’analyse du contexte actuel. Même un +1,5 but est rejeté si la cote n’est pas justifiée.</p></aside></section>
          <section className="lesson-list">{lostSelections.length ? lostSelections.map((selection, lessonIndex) => <article className="glass-card lesson-card" key={`${selection.ticketTitle}-${selection.id}`}><div className="lesson-number"><AlertTriangle size={17} /><span>LEÇON {String(lessonIndex + 1).padStart(2, "0")}</span></div><div className="lesson-body"><div className="lesson-meta"><span>{normalizedSport(selection.sport)} · {selection.league || "Ligue non renseignée"}</span><time>{formatDate(selection.ticketDate)}</time></div><h3>{selection.selection_label}</h3><p>{selection.event_name} · {selection.market_type} · cote {formatOdds(selection.odds)}</p>{selection.referee && <small>Arbitre : {selection.referee}</small>}<div className="lesson-points">{(selection.rationale || "Résultat non conforme au scénario prévu.").split("\n").map((point, index) => <div className={`lesson-point lesson-point-${Math.min(index, 2)}`} key={index}><span>{index === 0 ? "Résultat" : index === 1 ? "Erreur" : "À retenir"}</span><p>{point.replace(/^[•✓✕]\s*/, "")}</p></div>)}</div><button onClick={() => { const ticket = tickets.find((item) => item.title === selection.ticketTitle); if (ticket) { setExpanded(ticket.id); setView("history"); } }}>Ouvrir {displayTicketTitle(selection.ticketTitle, selection.ticketDate)}</button></div></article>) : <div className="glass-card empty">Aucune sélection perdue à analyser.</div>}</section>
          </details>
        </div>}

        {view === "story" && <div className="content story-page">
          <section className="glass-card story-hero"><span className="eyebrow">NOTRE PARCOURS</span><h2>Des intuitions aux décisions mesurées</h2><p>MatchLens s’est construit ticket après ticket : chaque résultat est conservé, chaque erreur devient une leçon et aucune sélection n’est ajoutée uniquement pour gonfler une cote.</p></section>
          <section className="storyline">
            <article><span>28 AOÛT</span><h3>Le point de départ</h3><p>Premier combiné suivi, premières données fiables et lancement de la série A.</p></article>
            <article><span>LA MÉTHODE</span><h3>Deux à trois choix, pas davantage</h3><p>Football et volleyball, marchés analysés largement, puis sélection prudente des meilleures values.</p></article>
            <article><span>LA DISCIPLINE</span><h3>Jamais plus de deux pertes</h3><p>Après deux échecs consécutifs, la mise est réduite pendant trois jours, puis la méthode reprend normalement.</p></article>
            <article><span>AUJOURD’HUI</span><h3>{won} combinés gagnés</h3><p>{success}% de réussite sur {settled.length} tickets réglés, avec une limite de deux pertes consécutives avant réévaluation.</p></article>
          </section>
          <p className="story-disclaimer">Cette storyline repose exclusivement sur les résultats enregistrés. Elle décrit le passé et ne promet aucun gain futur.</p>
        </div>}

        {view === "story" && <div className="content faq-page">
          <div className="history-title"><div><span className="eyebrow">QUESTIONS FRÉQUENTES</span><h2>Comprendre MatchLens</h2></div></div>
          <section className="faq-list">
            <details className="glass-card"><summary>Qu’est-ce que MatchLens ?</summary><p>Un suivi transparent de combinés sportifs quotidiens, centré sur les statistiques, la discipline et l’apprentissage après chaque résultat.</p></details>
            <details className="glass-card"><summary>Le combiné du jour est-il garanti ?</summary><p>Non. Aucun pari sportif n’est garanti. MatchLens vise à mieux sélectionner et documenter les choix, sans supprimer le risque.</p></details>
            <details className="glass-card"><summary>Comment le combiné est-il construit ?</summary><p>Le programme football et volleyball est balayé largement. Deux à trois sélections maximum sont retenues uniquement lorsqu’elles présentent une cohérence et une value suffisantes.</p></details>
            <details className="glass-card"><summary>Comment les statistiques sont-elles calculées ?</summary><p>Elles proviennent des tickets réellement publiés et clôturés. Les paris en attente ou exclus ne sont pas comptés comme gagnés ou perdus.</p></details>
            <details className="glass-card"><summary>Pourquoi la limite de deux pertes consécutives ?</summary><p>C’est une règle de protection : au deuxième ticket perdu d’affilée, la série est interrompue afin d’analyser les causes avant de repartir.</p></details>
            <details className="glass-card"><summary>Comment sont choisis les noms des combinés ?</summary><p>La première série complète, de A à Z, porte des noms de joueurs brésiliens, sans changement lié au mois. Après Z, la série AA à AZ passera aux joueurs français. Le chiffre progresse dans une même lettre et repart à 1 après un ticket perdu. Les données et les résultats historiques restent inchangés ; seul leur nom d’affichage suit cette logique.</p></details>
            <details className="glass-card"><summary>Quelle différence entre un membre et un administrateur ?</summary><p>Les membres consultent le combiné du jour, l’historique, les statistiques et les leçons. Seul l’administrateur peut publier, modifier ou supprimer un ticket.</p></details>
          </section>
        </div>}
      </section>
    </main>
  );
}

