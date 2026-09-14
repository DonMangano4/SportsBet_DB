import { requireChatGPTUser } from "./chatgpt-auth";
import MangaBetApp from "./mangabet-app";

export const dynamic = "force-dynamic";

const ADMIN_EMAIL = "mangano.anthony4@gmail.com";

export default async function Home() {
  const user = await requireChatGPTUser("/");
  const isAdmin = user.email.toLowerCase() === ADMIN_EMAIL;
  return <MangaBetApp displayName={user.displayName} isAdmin={isAdmin} />;
}
