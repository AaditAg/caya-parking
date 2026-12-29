import { getDb } from "@/db/client";
import { getMapData } from "@/server/queries";
import { getActor } from "@/server/session";

export async function GET() {
  const actor = await getActor();
  if (!actor) return Response.json({ error: "Please log in." }, { status: 401 });
  return Response.json(await getMapData(getDb(), actor), { headers: { "Cache-Control": "private, no-store" } });
}
