import { env } from "cloudflare:workers";
import { getUser } from "@/app/auth";
import { isAdminEmail } from "@/lib/admin";
import { prewarmCrests } from "@/lib/crest-store";
import { bestScan, normaliseScan, oddsGap, retryPrompt, SCAN_PROMPT, SCAN_SCHEMA, type ScannedTicket } from "@/lib/ticket-scan";

const MODELS = ["@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.2-11b-vision-instruct"];
const MAX_BYTES = 4_500_000;

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function withCrests<T extends { legs: Array<{ eventName: string; sport?: string }> }>(scan: T): Promise<T> {
  await prewarmCrests(scan.legs).catch(() => undefined);
  return scan;
}

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return json({ error: "Authentification requise" }, 401);
  if (!isAdminEmail(user.email)) return json({ error: "Accès administrateur requis" }, 403);
  const ai = (env as unknown as { AI?: { run(model: string, input: unknown): Promise<unknown> } }).AI;
  if (!ai) return json({ error: "Workers AI n'est pas activé sur ce déploiement (binding AI manquant)." }, 501);

  const body = await request.json().catch(() => null) as { image?: string } | null;
  const image = body?.image;
  if (!image || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) return json({ error: "Image invalide (JPEG, PNG ou WebP)." }, 400);
  if (image.length > MAX_BYTES) return json({ error: "Image trop lourde." }, 413);

  let lastError = "";
  const attempts: Array<{ scan: ScannedTicket; model: string }> = [];
  const run = async (model: string, prompt: string) => {
    const messages = [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] }];
    const result = await ai.run(model, { messages, max_tokens: 1500, temperature: 0, response_format: { type: "json_schema", json_schema: SCAN_SCHEMA } }) as { response?: unknown };
    return normaliseScan(result?.response);
  };
  for (const model of MODELS) {
    try {
      let scan = await run(model, SCAN_PROMPT);
      // Jambe manquante (produit des cotes ≠ cote totale) : second passage avec le même modèle, en lui disant ce qui manque.
      if (scan.legs.length && oddsGap(scan) > 0.015) {
        try { const again = await run(model, retryPrompt(scan)); if (again.legs.length) attempts.push({ scan: again, model }); } catch { /* ignoré */ }
      }
      if (scan.legs.length) attempts.push({ scan, model });
      else lastError = scan.warnings[0] ?? "Aucune sélection détectée";
      const best = bestScan(attempts.map((a) => a.scan));
      if (best && oddsGap(best) <= 0.015) return json(await withCrests({ ...best, model: attempts.find((a) => a.scan === best)?.model ?? model }));
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      // Llama 3.2 Vision demande d'accepter une licence à la première utilisation.
      if (model.includes("llama-3.2") && /agree|license/i.test(lastError)) {
        try { await ai.run(model, { prompt: "agree" }); } catch { /* ignoré */ }
      }
    }
  }
  const fallback = bestScan(attempts.map((a) => a.scan));
  if (fallback) return json(await withCrests({ ...fallback, model: attempts.find((a) => a.scan === fallback)?.model, warnings: [...fallback.warnings, "Il manque probablement une sélection : utilise « Ajouter une ligne » pour la compléter."] }));
  return json({ legs: [], totalOdds: null, stake: null, betId: null, warnings: [`Lecture automatique impossible (${lastError.slice(0, 160)}). Saisis le ticket à la main ci-dessous.`] });
}
