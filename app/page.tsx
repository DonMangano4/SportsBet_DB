import { requireChatGPTUser } from "./chatgpt-auth";
import MatchLensApp from "./matchlens-app";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireChatGPTUser("/");
  const isAdmin = isAdminEmail(user.email);
  return <MatchLensApp displayName={user.displayName} isAdmin={isAdmin} />;
}
