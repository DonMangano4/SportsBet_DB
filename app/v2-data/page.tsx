import { requireChatGPTUser } from "../chatgpt-auth";
import LiveV2 from "./live-v2";

export const dynamic = "force-dynamic";

export default async function V2DataPage() {
  await requireChatGPTUser("/v2-data");
  return <LiveV2 />;
}
