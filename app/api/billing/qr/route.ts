import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response("Authentification requise", { status: 401 });
  const data = new URL(request.url).searchParams.get("data");
  if (!data || !data.startsWith("https://checkout.stripe.com/")) return new Response("Lien invalide", { status: 400 });
  const svg = await QRCode.toString(data, { type: "svg", margin: 2, color: { dark: "#171005", light: "#fffaf0" } });
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "no-store" } });
}
