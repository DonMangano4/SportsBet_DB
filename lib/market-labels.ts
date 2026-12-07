// Libellés canoniques : un même marché ne doit jamais apparaître sous deux noms
// (« Volley » / « Volleyball », « Handicap sets » / « Volleyball Handicap sets »…),
// sinon les statistiques par marché éclatent l'échantillon et deviennent illisibles.

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function canonicalSport(sport: string): string {
  const s = plain(sport);
  if (s.startsWith("volley")) return "Volleyball";
  if (s === "football" || s === "foot" || s === "soccer") return "Football";
  return sport.trim();
}

export function canonicalMarketType(market: string): string {
  const m = plain(market).replace(/^(volleyball|volley|football|foot)\s+/, "");
  if (m.includes("handicap") && m.includes("set")) return "Handicap sets";
  if (m.includes("score exact") && m.includes("set")) return "Score exact en sets";
  if (m.includes("total") && m.includes("set")) return "Total de sets";
  if (m.includes("vainqueur")) return "Vainqueur du match";
  return market.trim();
}

/** Handicap de sets : un handicap négatif se joue « Pour » le favori ; le reste est conservé tel quel. */
export function canonicalDirection(direction: string | null | undefined, market: string, line: number | null | undefined): string | null {
  if (direction == null) return null;
  if (canonicalMarketType(market) === "Handicap sets" && plain(direction) === "handicap" && line != null && Number(line) < 0) return "Pour";
  return direction;
}

type LegLabels = { sport: string; marketType: string; direction?: string | null; line?: number | null };

/** Retourne la jambe avec ses libellés canoniques (le reste est inchangé). */
export function normaliseLegLabels<T extends LegLabels>(leg: T): T {
  const marketType = canonicalMarketType(leg.marketType);
  return { ...leg, sport: canonicalSport(leg.sport), marketType, direction: canonicalDirection(leg.direction, marketType, leg.line) };
}

type StoredLegLabels = { sport: string; market_type: string; direction?: string | null; line?: number | null };

/** Même chose pour une ligne lue en base (colonnes en snake_case). */
export function normaliseStoredLegLabels<T extends StoredLegLabels>(row: T): T {
  const market_type = canonicalMarketType(row.market_type);
  return { ...row, sport: canonicalSport(row.sport), market_type, direction: canonicalDirection(row.direction, market_type, row.line) };
}
