import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MangaBetApp from "./mangabet-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("display_name, role").eq("id", data.user.id).single();
  return <MangaBetApp displayName={profile?.display_name || data.user.email || "Membre"} isAdmin={profile?.role === "admin"} />;
}
