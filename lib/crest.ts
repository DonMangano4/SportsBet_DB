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


/** Code pays (ISO) -> dossier du site football-logos.cc. */
const LOGOS_COUNTRY: Record<string, string> = {
  "gb-eng": "england", "gb-sct": "scotland", "gb-wls": "wales", "gb-nir": "northern-ireland", gb: "england", ie: "ireland",
  es: "spain", it: "italy", de: "germany", fr: "france", pt: "portugal", nl: "netherlands", be: "belgium", tr: "turkey",
  gr: "greece", ch: "switzerland", at: "austria", dk: "denmark", se: "sweden", no: "norway", pl: "poland", cz: "czech-republic",
  hr: "croatia", rs: "serbia", ro: "romania", ua: "ukraine", ru: "russia", br: "brazil", ar: "argentina", us: "usa", mx: "mexico",
};
export const logosCountry = (code?: string | null) => (code ? LOGOS_COUNTRY[code.toLowerCase()] ?? null : null);

const GENERIC = new Set(["calcio", "club", "de", "del", "la", "le", "the"]);
const tokens = (s: string) => crestSlug(s).split("-").filter((w) => w && !/^\d+$/.test(w) && !GENERIC.has(w));

/**
 * Page pays de football-logos.cc (HTML) -> URL de l'écusson du club, ou null.
 * On lit toutes les images assets.football-logos.cc/logos/<pays>/<taille>/<club>.<hash>.<png|svg>, on garde la plus grande par club,
 * puis on retient le club dont le nom contient tous les mots de l'équipe (le plus court d'abord).
 */
export function pickFootballLogo(html: string, team: string): string | null {
  const wanted = tokens(team);
  if (!wanted.length) return null;
  const best = new Map<string, { size: number; url: string }>();
  for (const m of html.matchAll(/https:\/\/assets\.football-logos\.cc\/logos\/[a-z0-9-]+\/(\d+)x\d+\/([a-z0-9-]+)\.[0-9a-f]{6,}\.(?:png|svg)/g)) {
    const size = Number(m[1]);
    if (!best.has(m[2]) || size > best.get(m[2])!.size) best.set(m[2], { size, url: m[0] });
  }
  const scored = [...best.entries()].map(([slug, v]) => ({ slug, url: v.url, toks: slug.split("-").filter((w) => !/^\d+$/.test(w)) }))
    .filter((c) => wanted.every((w) => c.toks.includes(w)) || (c.toks.length > 0 && c.toks.every((w) => wanted.includes(w))))
    .sort((a, b) => Math.abs(a.toks.length - wanted.length) - Math.abs(b.toks.length - wanted.length));
  return scored[0]?.url ?? null;
}
