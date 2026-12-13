/** Écussons : recherche et choix du bon résultat (fonctions pures, testées). */

export const normTeam = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const NOISE = new Set(["fc", "afc", "cf", "sc", "sk", "ac", "as", "ss", "us", "fk", "bk", "jk", "ca", "cd", "sv", "vfb", "vfl", "tsg", "rb", "ssc", "fcv"]);

/** Identifiant stable d'un club (nom sans accents ni sigles). */
export function crestSlug(team: string): string {
  const words = normTeam(team).split(" ").filter((w) => w && !NOISE.has(w));
  return words.join("-") || normTeam(team).replace(/ /g, "-");
}

/** Requêtes à essayer, de la plus précise à la plus large. */
export function crestQueries(team: string): string[] {
  const clean = team.replace(/\s*\((?:F|H|W|M)\)\s*$/i, "").trim();
  const stripped = clean.split(/\s+/).filter((w) => !NOISE.has(normTeam(w))).join(" ");
  // Noms officiels italiens/turcs : « AC Pisa 1909 », « Benevento Calcio » -> « Pisa », « Benevento » (année et « Calcio » retirés).
  const short = stripped.replace(/\b(?:1[89]|20)\d{2}\b/g, "").replace(/\bcalcio\b/gi, "").replace(/\s+/g, " ").trim();
  return [...new Set([clean, stripped, short].filter(Boolean))];
}

type TeamHit = { strTeam?: string; strTeamAlternate?: string; strSport?: string; strBadge?: string | null; strGender?: string };

/** URL du badge du résultat qui correspond au club demandé (football uniquement), ou null. */
export function pickBadge(payload: unknown, team: string): string | null {
  const teams = ((payload as { teams?: TeamHit[] | null } | null)?.teams ?? []).filter((t) => t.strBadge && /soccer|football/i.test(t.strSport ?? ""));
  const wanted = crestSlug(team);
  const names = (t: TeamHit) => [t.strTeam, ...(t.strTeamAlternate ?? "").split(",")].filter(Boolean).map((n) => crestSlug(String(n).trim()));
  const exact = teams.find((t) => names(t).includes(wanted));
  if (exact) return exact.strBadge!;
  const near = teams.find((t) => names(t).some((n) => n.length >= 4 && (n.includes(wanted) || wanted.includes(n))));
  return near?.strBadge ?? null;
}
