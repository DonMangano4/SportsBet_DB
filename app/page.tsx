import { redirect } from "next/navigation";
import { getUser } from "./auth";
import MatchLensApp from "./matchlens-app";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getUser();
  if (!user) redirect("/acces-refuse");
  const isAdmin = isAdminEmail(user.email);
  return <MatchLensApp displayName={user.displayName} isAdmin={isAdmin} />;
}
