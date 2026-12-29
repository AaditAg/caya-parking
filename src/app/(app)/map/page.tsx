import type { Metadata } from "next";
import { MapHome } from "@/components/home/MapHome";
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
  return <MapHome initial={data} openVilla={need?.villaId ?? null} routeTo={routeTo} />;
}
