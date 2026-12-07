// Statistiques par jambe : la seule façon honnête de savoir si la méthode a un avantage.
// Un ticket agrège plusieurs jambes et cache la variance ; on mesure donc chaque jambe
// contre la probabilité implicite de sa cote, avec un intervalle de confiance.

export type LegLike = {
  market_type: string;
  direction?: string | null;
  line?: number | null;
  odds: number;
  status: string;
  model_probability?: number | null;
  market_probability?: number | null;
  odds_taken?: number | null;
  closing_odds?: number | null;
};
export type TicketWithLegs = { status: string; selections: readonly LegLike[] };

/** Nombre minimal de jambes réglées avant de tirer une conclusion sur un marché. */
export const MIN_LEGS_FOR_VERDICT = 30;

/** Intervalle de Wilson (95 % par défaut) : fiable pour les petits échantillons et les taux extrêmes. */
export function wilsonInterval(wins: number, n: number, z = 1.96): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 1 };
  const p = wins / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

/** Probabilité d'enchaîner `streak` réussites avec une probabilité `p` par ticket. */
export function streakProbability(p: number, streak: number): number {
  return Math.pow(Math.min(1, Math.max(0, p)), streak);
}

const normalise = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Regroupe les libellés français de la base en familles de marché stables. */
export function marketFamily(leg: Pick<LegLike, "market_type" | "direction" | "line">): string {
  const market = normalise(leg.market_type);
  const dir = normalise(leg.direction ?? "");
  const side = dir.startsWith("plus") ? "over" : dir.startsWith("moins") ? "under" : dir.startsWith("pour") ? "fav" : "";
  const line = leg.line == null ? "" : ` ${Math.abs(Number(leg.line))}`;
  if (market.includes("bet builder")) return "Bet Builder";
  if (market.includes("buts equipe")) return `Buts équipe ${side || "?"}${line}`.trim();
  if (market.includes("buts match")) return `Buts match ${side || "?"}${line}`.trim();
  if (market.includes("cartons equipe")) return `Cartons équipe ${side || "?"}${line}`.trim();
  if (market.includes("cartons match")) return `Cartons match ${side || "?"}${line}`.trim();
  if (market.includes("handicap")) return `Handicap sets ${Number(leg.line ?? 0) > 0 ? "+" : "-"}${Math.abs(Number(leg.line ?? 0))}`.replace(/ [+-]0$/, "");
  if (market.includes("score exact")) return "Score exact en sets";
  if (market.includes("deux equipes")) return "Les deux équipes marquent";
  if (market.includes("vainqueur")) return "Vainqueur du match";
  return leg.market_type;
}

export type FamilyStats = {
  family: string;
  legs: number;
  wins: number;
  hitRate: number;
  impliedRate: number;
  /** hitRate - impliedRate, en points de probabilité (0.02 = +2 pts). */
  edge: number;
  low: number;
  high: number;
  /** « enough » seulement si l'échantillon est assez grand ET que l'intervalle exclut le taux implicite. */
  verdict: "insufficient" | "no_edge_detected" | "above_market" | "below_market";
};

function verdictFor(legs: number, impliedRate: number, low: number, high: number): FamilyStats["verdict"] {
  if (legs < MIN_LEGS_FOR_VERDICT) return "insufficient";
  if (low > impliedRate) return "above_market";
  if (high < impliedRate) return "below_market";
  return "no_edge_detected";
}

const isSettled = (status: string) => status === "won" || status === "lost";

function summarise(family: string, legs: readonly LegLike[]): FamilyStats {
  const wins = legs.filter((leg) => leg.status === "won").length;
  const n = legs.length;
  const hitRate = n ? wins / n : 0;
  const impliedRate = n ? legs.reduce((sum, leg) => sum + 1 / Number(leg.odds), 0) / n : 0;
  const { low, high } = wilsonInterval(wins, n);
  return { family, legs: n, wins, hitRate, impliedRate, edge: hitRate - impliedRate, low, high, verdict: verdictFor(n, impliedRate, low, high) };
}

export function legStats(tickets: readonly TicketWithLegs[]) {
  const legs = tickets.flatMap((ticket) => ticket.selections).filter((leg) => isSettled(leg.status) && Number(leg.odds) > 1);
  const groups = new Map<string, LegLike[]>();
  for (const leg of legs) {
    const key = marketFamily(leg);
    groups.set(key, [...(groups.get(key) ?? []), leg]);
  }
  const families = [...groups.entries()].map(([family, items]) => summarise(family, items)).sort((a, b) => b.legs - a.legs || a.family.localeCompare(b.family));
  return { overall: summarise("Toutes les jambes", legs), families };
}

/** Score de Brier (plus bas = mieux). 0.25 = pile ou face ; compare le modèle à la probabilité du marché. */
export function brierScores(tickets: readonly TicketWithLegs[]) {
  const rows = tickets.flatMap((ticket) => ticket.selections).filter((leg) => isSettled(leg.status));
  const outcome = (leg: LegLike) => (leg.status === "won" ? 1 : 0);
  const withModel = rows.filter((leg) => leg.model_probability != null);
  const withMarket = rows.filter((leg) => leg.market_probability != null);
  const mean = (items: LegLike[], pick: (leg: LegLike) => number) =>
    items.length ? items.reduce((sum, leg) => sum + (pick(leg) - outcome(leg)) ** 2, 0) / items.length : null;
  return {
    modelLegs: withModel.length,
    model: mean(withModel, (leg) => Number(leg.model_probability)),
    marketLegs: withMarket.length,
    market: mean(withMarket, (leg) => Number(leg.market_probability)),
  };
}

/** Closing Line Value moyen : > 0 signifie que la cote prise était meilleure que la cote de clôture. */
export function closingLineValue(tickets: readonly TicketWithLegs[]) {
  const rows = tickets.flatMap((ticket) => ticket.selections)
    .filter((leg) => Number(leg.odds_taken) > 1 && Number(leg.closing_odds) > 1);
  if (!rows.length) return { legs: 0, average: null as number | null, positiveShare: null as number | null };
  const values = rows.map((leg) => Number(leg.odds_taken) / Number(leg.closing_odds) - 1);
  return {
    legs: rows.length,
    average: values.reduce((a, b) => a + b, 0) / values.length,
    positiveShare: values.filter((value) => value > 0).length / values.length,
  };
}
