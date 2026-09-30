import { createClient } from "@/lib/supabase/server";

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return Response.json({ error: "Authentification requise" }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  if (profile?.role !== "admin") return Response.json({ error: "Accès administrateur requis" }, { status: 403 });
  const { id } = await context.params;
  const { error } = await supabase.from("tickets").delete().eq("id", Number(id));
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
