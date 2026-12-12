// Lecture d'une capture Betano : normalisation de ce que renvoie le modèle de vision (Workers AI)
// en sélections MatchLens. Tout est déterministe et modifiable par l'utilisateur avant création.

export type ScannedLeg = {
  sport: string; eventName: string; marketType: string; direction: string; line: number | null;
  selectionLabel: string; odds: number; raw: string;
};
export type ScannedTicket = {
  legs: ScannedLeg[]; totalOdds: number | null; stake: number | null; betId: string | null;
  warnings: string[];
};

export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[^0-9,.\-]/g, "").replace(",", ".");
  const n = Number(cleaned);
  return cleaned && Number.isFinite(n) ? n : null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function classifySport(text: string, hint?: string): string {
  const t = norm(`${hint ?? ""} ${text}`);
  if (/volley|\bsets?\b/.test(t)) return "Volleyball";
  if (/basket/.test(t)) return "Basketball";
  return "Football";
}

/** Déduit marché, sens et ligne depuis les textes imprimés par Betano. */
export function classifyMarket(marketText: string, selectionText: string, sport: string, eventName = "") {
  const t = norm(`${marketText} ${selectionText}`);
  const lineMatch = t.match(/(\d+(?:[.,]\d+)?)/);
  const line = lineMatch ? Number(lineMatch[1].replace(",", ".")) : null;
  const under = /moins|under|\-\s?\d/.test(t) && !/\+\s?\d/.test(t);
  const direction = under ? "Moins de" : "Plus de";
  let marketType = "Buts équipe";
  if (sport === "Volleyball") marketType = /handicap/.test(t) ? "Handicap sets" : /exact|score/.test(t) ? "Score exact en sets" : "Vainqueur du match";
  else if (sport === "Basketball") marketType = "Vainqueur du match";
  else if (/carton|card|booking/.test(t)) marketType = /match|total/.test(norm(marketText)) && !/equipe|team/.test(norm(marketText)) ? "Cartons match" : "Cartons équipe";
  else if (/corner/.test(t)) marketType = "Corners";
  else if (/deux equipes|btts|both teams/.test(t)) marketType = "Les deux équipes marquent";
  else if (/\bbut|goal/.test(t)) {
    // « Buts équipe » dès qu'une des deux équipes du match est citée dans le marché ou la sélection.
    const teams = eventName.split(/\s+[–-]\s+/).map(norm).filter((x) => x.length > 2);
    const text = norm(`${marketText} ${selectionText}`);
    marketType = teams.some((team) => text.includes(team)) || /equipe|team|domicile|exterieur/.test(text) ? "Buts équipe" : "Buts match";
  }
  else if (/gagne|vainqueur|1x2|resultat/.test(t)) marketType = "Résultat du match";
  return { marketType, direction, line };
}

type RawLeg = Record<string, unknown>;

export function normaliseScan(raw: unknown): ScannedTicket {
  const data = (typeof raw === "string" ? safeJson(raw) : raw) as Record<string, unknown> | null;
  const warnings: string[] = [];
  const rawLegs = Array.isArray(data?.legs) ? (data!.legs as RawLeg[]) : [];
  const legs: ScannedLeg[] = [];
  for (const leg of rawLegs) {
    const event = String(leg.event ?? leg.match ?? "").replace(/\s+-\s+|\s+vs\.?\s+/gi, " – ").trim();
    const selection = String(leg.selection ?? "").trim();
    const market = String(leg.market ?? "").trim();
    const odds = toNumber(leg.odds);
    if (!event || !selection || !odds || odds <= 1) { warnings.push(`Sélection illisible ignorée : ${selection || event || "?"}`); continue; }
    const sport = classifySport(`${event} ${market} ${selection}`, String(leg.sport ?? ""));
    const { marketType, direction, line } = classifyMarket(market, selection, sport, event);
    legs.push({ sport, eventName: event, marketType, direction, line, selectionLabel: selection.replace(/\./g, ","), odds, raw: `${market} · ${selection}` });
  }
  const totalOdds = toNumber(data?.total_odds);
  const product = legs.reduce((a, l) => a * l.odds, 1);
  if (legs.length && totalOdds && Math.abs(product - totalOdds) > 0.03) warnings.push(`Cote totale lue ${totalOdds.toFixed(2)} ≠ produit des cotes ${product.toFixed(2)} : vérifie les cotes.`);
  if (!legs.length) warnings.push("Aucune sélection détectée : essaie une capture plus nette ou saisis le ticket à la main.");
  const betId = data?.bet_id ? String(data.bet_id).replace(/\D/g, "") || null : null;
  return { legs, totalOdds, stake: toNumber(data?.stake), betId, warnings };
}

/** Écart relatif entre la cote totale lue et le produit des cotes des jambes (0 = cohérent). */
export function oddsGap(scan: ScannedTicket): number {
  if (!scan.legs.length || !scan.totalOdds) return 0;
  const product = scan.legs.reduce((a, l) => a * l.odds, 1);
  return Math.abs(product - scan.totalOdds) / scan.totalOdds;
}

/** Garde la meilleure lecture : cohérente avec la cote totale d'abord, sinon celle qui a le plus de jambes. */
export function bestScan(scans: ScannedTicket[]): ScannedTicket | null {
  const usable = scans.filter((x) => x.legs.length);
  if (!usable.length) return null;
  return [...usable].sort((a, b) => (oddsGap(a) > 0.015 ? 1 : 0) - (oddsGap(b) > 0.015 ? 1 : 0) || b.legs.length - a.legs.length || oddsGap(a) - oddsGap(b))[0];
}

/** Second passage quand une jambe manque : on indique au modèle ce qui a déjà été lu. */
export function retryPrompt(first: ScannedTicket): string {
  const read = first.legs.map((l) => `${l.eventName} @${l.odds}`).join(" ; ");
  return `${SCAN_PROMPT}\n\nATTENTION : une première lecture n'a trouvé que ${first.legs.length} sélection(s) (${read}) alors que la cote totale du ticket est ${first.totalOdds}. Il manque au moins une sélection : relis TOUTE la liste du ticket, de la première à la dernière carte, y compris les cartes en bas (ex. « Plus de 0.5 – Burnley FC », volley, etc.). Le produit des cotes doit égaler la cote totale.`;
}

function safeJson(text: string): unknown {
  const start = text.indexOf("{"); const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export const SCAN_PROMPT = `Tu lis une capture d'écran d'un ticket de pari Betano (combiné). Réponds UNIQUEMENT par un objet JSON, sans texte autour :
{"bet_id": "numéro de ticket ou null", "total_odds": nombre, "stake": nombre ou null, "legs": [{"sport": "Football|Volleyball|Basketball", "event": "Équipe à domicile – Équipe visiteuse", "market": "libellé du marché tel qu'imprimé", "selection": "sélection telle qu'imprimée, avec la ligne (ex. Club Brugge +0,5 buts)", "odds": nombre}]}
Une entrée par sélection du combiné, dans l'ordre : un combiné a 2 à 3 sélections (« Double = 1 » : 2 sélections, « Triple = 1 » : 3), ne t'arrête pas à la première. L'ordre des équipes de l'événement est celui de la carte : la première équipe affichée est celle qui reçoit (domicile), la seconde est la visiteuse ; ne les inverse jamais. Pour un marché d'équipe (ex. « Elche CF - Total des buts Plus de/Moins de »), mets le nom de l'équipe concernée dans « selection » (ex. Elche CF +0,5 but). Recopie fidèlement les noms d'équipes et les cotes (nombre décimal avec point). N'invente rien : si une valeur est illisible, mets null.`;

export const SCAN_SCHEMA = {
  type: "object",
  properties: {
    bet_id: { type: ["string", "null"] }, total_odds: { type: ["number", "null"] }, stake: { type: ["number", "null"] },
    legs: { type: "array", items: { type: "object", properties: {
      sport: { type: "string" }, event: { type: "string" }, market: { type: "string" }, selection: { type: "string" }, odds: { type: "number" },
    }, required: ["event", "selection", "odds"] } },
  },
  required: ["legs"],
};
