import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const apiKey = (env as any).OPENAI_API_KEY as string | undefined;
  if (!apiKey) return Response.json({ error: "L’import intelligent sera activé après l’ajout de la clé OpenAI." }, { status: 503 });
  const form = await request.formData();
  const file = form.get("capture");
  if (!(file instanceof File)) return Response.json({ error: "Capture manquante." }, { status: 400 });
  if (file.size > 5_000_000 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) return Response.json({ error: "Utilise une image PNG, JPG ou WEBP de moins de 5 Mo." }, { status: 400 });
  const dataUrl = `data:${file.type};base64,${bytesToBase64(new Uint8Array(await file.arrayBuffer()))}`;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: (env as any).OPENAI_VISION_MODEL || "gpt-5-mini",
      input: [{ role: "user", content: [
        { type: "input_text", text: `Lis ce ticket de paris sportifs. Retourne uniquement du JSON valide, sans markdown, sous cette forme :
{"ticketDate":"YYYY-MM-DD ou chaîne vide","title":"","selections":[{"sport":"Football|Basketball|Volleyball","league":"Toutes","eventName":"Équipe A – Équipe B","teamChoice":"Équipe A|Équipe B|Les deux","marketType":"Buts équipe|Buts match|Résultat du match|Cartons équipe|Cartons match|Corners|Tirs cadrés|Fautes|Bet Builder|Handicap sets|Total de sets|Vainqueur du match|Score exact en sets|Points équipe|Total de points","direction":"Plus de|Moins de|Pour","line":1.5,"selectionLabel":"libellé exact","odds":1.50,"rationale":"","reasons":[]}]}
Une cote Bet Builder reste une seule sélection cotée. N'invente aucune information illisible.` },
        { type: "input_image", image_url: dataUrl, detail: "high" },
      ] }],
    }),
  });
  if (!response.ok) return Response.json({ error: "La lecture de la capture a échoué." }, { status: 502 });
  const result = await response.json() as any;
  const text = result.output_text ?? result.output?.flatMap((item: any) => item.content ?? []).find((item: any) => item.type === "output_text")?.text;
  try {
    return Response.json(JSON.parse(String(text).replace(/^\`\`\`json\s*|\s*\`\`\`$/g, "")));
  } catch {
    return Response.json({ error: "La capture a été lue, mais le ticket n’a pas pu être structuré." }, { status: 422 });
  }
}
