import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

type Match = { country: string; league: string; home_team: string; away_team: string; bookmakerOdds?: string };

function buildPrompt(date: string, question: string, matches: Match[], candidates: Match[]) {
  return `Tu es l'assistant d'analyse prudente de MangaBet. Analyse les rencontres du ${date}.

Règles impératives :
- retenir au maximum 2 à 3 sélections avec une vraie value ;
- viser une cote combinée entre 2,00 et 3,20, sans ajouter un pari uniquement pour augmenter la cote ;
- privilégier les marchés simples, surtout les buts d'équipe +0,5 ou +1,5 ;
- accepter explicitement "aucun pari" si les données sont insuffisantes ;
- contrôler forme récente, production offensive, défense adverse, domicile/extérieur, absences, rotations, repos, motivation, arbitre pour les cartons et volatilité ;
- distinguer solidité et value ; une petite cote n'est pas une preuve de robustesse ;
- indiquer les sources consultées et pourquoi chaque match a été retenu ou éliminé.

Consigne utilisateur : ${question || "Cherche les meilleures values de la journée."}

Cotes saisies par le bookmaker :
${candidates.length ? candidates.map((m) => `- ${m.home_team} - ${m.away_team} (${m.league}) : ${m.bookmakerOdds}`).join("\n") : "Aucune cote saisie : propose une présélection, sans prétendre calculer une value définitive."}

Programme CSV :
${matches.map((m) => `- ${m.country} | ${m.league} | ${m.home_team} - ${m.away_team}`).join("\n")}

Réponds en français avec : classement court, matchs écartés importants, 2-3 choix maximum, cote totale calculée uniquement à partir des cotes fournies, risques, sources et verdict JOUER ou NE PAS JOUER. Ne garantis jamais un gain.`;
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const apiKey = (env as any).OPENAI_API_KEY as string | undefined;
  if (!apiKey) return Response.json({ error: "L’analyse IA sera activée après l’ajout de la clé OpenAI dans les variables sécurisées." }, { status: 503 });
  const body = await request.json() as { date: string; question?: string; matches?: Match[]; candidates?: Match[]; sendToDiscord?: boolean };
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: (env as any).OPENAI_MODEL || "gpt-5-mini",
      input: buildPrompt(body.date, body.question ?? "", (body.matches ?? []).slice(0, 120), body.candidates ?? []),
      tools: [{ type: "web_search" }],
    }),
  });
  if (!response.ok) return Response.json({ error: "L’analyse IA n’a pas pu être générée." }, { status: 502 });
  const result = await response.json() as any;
  const analysis = result.output_text ?? result.output?.flatMap((item: any) => item.content ?? []).find((item: any) => item.type === "output_text")?.text ?? "Analyse vide.";
  const discordWebhook = (env as any).DISCORD_WEBHOOK_URL as string | undefined;
  if (body.sendToDiscord && discordWebhook) {
    const chunks = String(analysis).match(/[\s\S]{1,1900}/g) ?? [];
    for (const content of chunks) await fetch(discordWebhook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "MangaBet IA", content }) });
  }
  return Response.json({ analysis, discordSent: Boolean(body.sendToDiscord && discordWebhook) });
}
