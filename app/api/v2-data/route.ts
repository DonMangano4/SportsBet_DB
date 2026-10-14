import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BASE = "https://api.openligadb.de";
const currentYear = new Date().getUTCFullYear();
const allowedYears = new Set([currentYear - 1, currentYear]);
const isValidLeague = (value: string) => /^[a-zA-Z0-9_-]{1,30}$/.test(value);

async function upstream(path: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(BASE + path, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      next: { revalidate: 3600 },
    });
    if (!response.ok) throw new Error("Source indisponible (" + response.status + ")");
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error("Format de données inattendu");
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function score(m: Record<string, unknown>): [number | null, number | null] {
  const results = Array.isArray(m.matchResults) ? m.matchResults : [];
  const final = results.find((r): r is Record<string, unknown> =>
    !!r && typeof r === "object" && (r as Record<string, unknown>).resultTypeKind === "After90Minutes");
  return final && typeof final.pointsTeam1 === "number" && typeof final.pointsTeam2 === "number"
    ? [final.pointsTeam1, final.pointsTeam2] : [null, null];
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const season = Number(params.get("season") ?? currentYear);
  const kind = params.get("type") ?? "leagues";
  if (!allowedYears.has(season)) return NextResponse.json({ error: "Saison non autorisée" }, { status: 400 });
  try {
    if (kind === "leagues") {
      const raw = await upstream("/getavailableleagues/" + season);
      const leagues = raw.filter((v): v is Record<string, unknown> => !!v && typeof v === "object")
        .filter(v => typeof v.leagueShortcut === "string" && isValidLeague(v.leagueShortcut))
        .map(v => ({ code: v.leagueShortcut, name: String(v.leagueName || v.leagueShortcut) }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
      return NextResponse.json({ source: "OpenLigaDB", season, leagues });
    }
    if (kind === "matches") {
      const league = params.get("league") ?? "";
      if (!isValidLeague(league)) return NextResponse.json({ error: "Compétition invalide" }, { status: 400 });
      const raw = await upstream("/getmatchdata/" + league + "/" + season);
      const matches = raw.filter((v): v is Record<string, unknown> => !!v && typeof v === "object")
        .map(m => {
          const home = m.team1 && typeof m.team1 === "object" ? m.team1 as Record<string, unknown> : {};
          const away = m.team2 && typeof m.team2 === "object" ? m.team2 as Record<string, unknown> : {};
          const [homeGoals, awayGoals] = score(m);
          return {
            id: m.matchID, date: m.matchDateTimeUTC || m.matchDateTime,
            home: String(home.teamName || "?"), away: String(away.teamName || "?"),
            homeGoals, awayGoals,
            finished: m.matchIsFinished === true && homeGoals !== null && awayGoals !== null,
          };
        });
      return NextResponse.json({ source: "OpenLigaDB", season, league, matches });
    }
    return NextResponse.json({ error: "Type inconnu" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Erreur de collecte" }, { status: 502 });
  }
}
