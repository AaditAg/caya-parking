import { getDb } from "@/db/client";
import { unreadCount } from "@/server/queries";
import { getActor } from "@/server/session";

export async function GET() {
  const actor = await getActor();
  if (!actor) return Response.json({ error: "Please log in." }, { status: 401 });
  return Response.json({ unread: await unreadCount(getDb(), actor) }, { headers: { "Cache-Control": "private, no-store" } });
}
