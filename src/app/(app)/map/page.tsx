import type { Metadata } from "next";
import { MapHome } from "@/components/home/MapHome";
import { Tour } from "@/components/home/Tour";
import { getDb } from "@/db/client";
import { getBooking, getMapData } from "@/server/queries";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: "Map" };

export default async function MapPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireActor();
  const q = await searchParams;
  const db = getDb();
  const data = await getMapData(db, actor);
  const need = data.needs.find((n) => n.id === q.need);
  const booking = typeof q.booking === "string" ? await getBooking(db, actor, q.booking) : null;
  const routeTo = booking?.status === "confirmed" ? (booking.role === "host" ? booking.owner.id : booking.host.id) : null;
  const mine = q.open === "offer" ? data.myVillaId : null;
  const start = mine !== null ? { kind: "villa" as const, id: mine, offer: true } : q.open === "find" && data.myVillaId !== null ? { kind: "find" as const } : need ? { kind: "villa" as const, id: need.villaId } : null;
  // Someone who came here for something in particular shouldn't have a tour in the way. They get it next time.
  const tour = q.tour === "1" || (!actor.tourSeen && !start && !routeTo);
  return <><MapHome initial={data} open={start} routeTo={routeTo} />{tour && <Tour villaId={data.myVillaId} />}</>;
}
