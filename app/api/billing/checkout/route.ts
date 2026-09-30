import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const appUrl = process.env.APP_URL;
  const body = await request.json() as { plan?: "monthly" | "annual" };
  const price = body.plan === "annual" ? process.env.STRIPE_PRICE_ANNUAL : process.env.STRIPE_PRICE_MONTHLY;
  if (!stripeKey || !price || !appUrl) return Response.json({ error: "Stripe sera activé après l’ajout des clés et des tarifs dans les variables sécurisées." }, { status: 503 });
  const params = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    customer_email: user.email ?? "",
    success_url: `${appUrl}/?payment=success`,
    cancel_url: `${appUrl}/?payment=cancelled`,
    "metadata[user_email]": user.email ?? "",
  });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { authorization: `Bearer ${stripeKey}`, "content-type": "application/x-www-form-urlencoded" }, body: params });
  if (!response.ok) return Response.json({ error: "Impossible de créer la session de paiement." }, { status: 502 });
  const session = await response.json() as { url?: string };
  return Response.json({ url: session.url });
}
