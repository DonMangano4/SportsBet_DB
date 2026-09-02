import { requireChatGPTUser } from "./chatgpt-auth";
import MangaBetApp from "./mangabet-app";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await requireChatGPTUser("/");
  return <MangaBetApp displayName={user.displayName} />;
}
