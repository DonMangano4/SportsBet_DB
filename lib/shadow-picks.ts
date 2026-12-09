// Suivi « paper trading » : toute la shortlist du jour est enregistrée, jouée ou non,
// pour obtenir assez de jambes pour distinguer le talent de la variance.
import type { LegLike } from "./leg-stats";

export const MAX_PICKS_PER_REQUEST = 300;
export const SHADOW_STATUSES = ["pending", "won", "lost", "void"] as const;
export type ShadowStatus = (typeof SHADOW_STATUSES)[number];

export type NormalizedPick = {
  pickKey: string; pickDate: string; source: "shortlist" | "scan"; sport: string; league: string | null;
  eventId: string | null; eventName: string; marketType: string; direction: string | null; line: number | null;
  selectionLabel: string; odds: number; modelProbability: number | null; marketProbability: number | null; kickoff: string | null;
};

type Raw = Record<string, unknown>;
const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
};
const optionalText = (value: unknown, max: number): string | null | undefined =>
  value === undefined || value === null || value === "" ? null : text(value, max) ?? undefined;
const probability = (value: unknown): number | null | undefined =>
  value === undefined || value === null ? null : typeof value === "number" && Number.isFinite(value) && value > 0 && value < 1 ? value : undefined;

export function normalizePick(raw: unknown): { ok: true; value: NormalizedPick } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "pick invalide" };
  const r = raw as Raw;
  const pickKey = text(r.pickKey, 300);
  if (!pickKey) return { ok: false, error: "pickKey manquant" };
  const pickDate = typeof r.pickDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.pickDate) ? r.pickDate : null;
  if (!pickDate) return { ok: false, error: "pickDate doit être AAAA-MM-JJ" };
  const sport = text(r.sport, 40); if (!sport) return { ok: false, error: "sport manquant" };
  const eventName = text(r.eventName, 200); if (!eventName) return { ok: false, error: "eventName manquant" };
  const marketType = text(r.marketType, 60); if (!marketType) return { ok: false, error: "marketType manquant" };
  const selectionLabel = text(r.selectionLabel, 250); if (!selectionLabel) return { ok: false, error: "selectionLabel manquant" };
  if (typeof r.odds !== "number" || !Number.isFinite(r.odds) || r.odds <= 1 || r.odds > 100) return { ok: false, error: "odds doit être > 1" };
  const line = r.line === undefined || r.line === null ? null : typeof r.line === "number" && Number.isFinite(r.line) ? r.line : undefined;
  if (line === undefined) return { ok: false, error: "line invalide" };
  const modelProbability = probability(r.modelProbability); if (modelProbability === undefined) return { ok: false, error: "modelProbability doit être entre 0 et 1" };
  const marketProbability = probability(r.marketProbability); if (marketProbability === undefined) return { ok: false, error: "marketProbability doit être entre 0 et 1" };
  const league = optionalText(r.league, 120); const direction = optionalText(r.direction, 40);
  const eventId = optionalText(r.eventId, 120); const kickoff = optionalText(r.kickoff, 60);
  if ([league, direction, eventId, kickoff].some((v) => v === undefined)) return { ok: false, error: "champ texte invalide" };
  const source = r.source === "scan" ? "scan" : "shortlist";
  return { ok: true, value: { pickKey, pickDate, source, sport, league: league ?? null, eventId: eventId ?? null, eventName, marketType, direction: direction ?? null, line, selectionLabel, odds: r.odds, modelProbability, marketProbability, kickoff: kickoff ?? null } };
}

/** Accepte `{ picks: [...] }` ou directement `[...]`. Les lignes invalides sont listées, pas fatales. */
export function parseShadowPayload(body: unknown): { picks: NormalizedPick[]; errors: Array<{ index: number; error: string }>; fatal?: string } {
  const list = Array.isArray(body) ? body : body && typeof body === "object" ? (body as Raw).picks : undefined;
  if (!Array.isArray(list)) return { picks: [], errors: [], fatal: "Le JSON doit contenir une liste « picks »" };
  if (!list.length) return { picks: [], errors: [], fatal: "La liste « picks » est vide" };
  if (list.length > MAX_PICKS_PER_REQUEST) return { picks: [], errors: [], fatal: `Maximum ${MAX_PICKS_PER_REQUEST} picks par import` };
  const picks: NormalizedPick[] = []; const errors: Array<{ index: number; error: string }> = []; const seen = new Set<string>();
  list.forEach((raw, index) => {
    const result = normalizePick(raw);
    if (!result.ok) return void errors.push({ index, error: result.error });
    if (seen.has(result.value.pickKey)) return void errors.push({ index, error: "doublon dans l’import" });
    seen.add(result.value.pickKey); picks.push(result.value);
  });
  return { picks, errors };
}

export type ShadowRow = {
  id: number; pick_date: string; source: string; sport: string; league?: string | null; event_name: string; market_type: string;
  direction?: string | null; line?: number | null; selection_label: string; odds: number; status: string;
  model_probability?: number | null; market_probability?: number | null; closing_odds?: number | null;
  solidity?: number | null; validated?: number | null; kickoff?: string | null;
};

/** Une jambe suivie se lit comme une jambe jouée ; la cote vue au scan sert de « cote prise » pour le CLV. */
export function shadowToLeg(row: ShadowRow): LegLike {
  return {
    market_type: row.market_type, direction: row.direction ?? null, line: row.line ?? null, odds: row.odds, status: row.status,
    model_probability: row.model_probability ?? null, market_probability: row.market_probability ?? null,
    odds_taken: row.odds, closing_odds: row.closing_odds ?? null, solidity: row.solidity ?? null,
  };
}
