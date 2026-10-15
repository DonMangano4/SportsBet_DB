import { requireChatGPTUser } from "./chatgpt-auth";
import MatchLensApp from "./matchlens-app";

export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "mangano.anthony4@gmail.com";

export default async function Home() {
  const user = await requireChatGPTUser("/");
  const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL;
  return <MatchLensApp displayName={user.displayName} isAdmin={isAdmin} />;
}
