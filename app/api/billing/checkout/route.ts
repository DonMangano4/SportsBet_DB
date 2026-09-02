import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const stripeKey = (env as any).STRIPE_SECRET_KEY as string | undefined;
  const appUrl = (env as any).APP_URL as string | undefined;
  const body = await request.json() as { plan?: "monthly" | "annual" };
  const price = body.plan === "annual" ? (env as any).STRIPE_PRICE_ANNUAL : (env as any).STRIPE_PRICE_MONTHLY;
  if (!stripeKey || !price || !appUrl) return Response.json({ error: "Stripe sera activé après l’ajout des clés et des tarifs dans les variables sécurisées." }, { status: 503 });
  const params = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    customer_email: user.email,
    success_url: `${appUrl}/?payment=success`,
    cancel_url: `${appUrl}/?payment=cancelled`,
    "metadata[user_email]": user.email,
  });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { authorization: `Bearer ${stripeKey}`, "content-type": "application/x-www-form-urlencoded" }, body: params });
  if (!response.ok) return Response.json({ error: "Impossible de créer la session de paiement." }, { status: 502 });
  const session = await response.json() as { url?: string };
  return Response.json({ url: session.url });
}
