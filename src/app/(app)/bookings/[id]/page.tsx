import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingView } from "@/components/BookingView";
import { Footer } from "@/components/ui/Footer";
import { getDb } from "@/db/client";
import { GATES, routerFromVilla, walkMinutes } from "@/lib/graph";
import { serverNow } from "@/server/clock";
import { getBooking } from "@/server/queries";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: "Booking" };

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const now = serverNow();
  const booking = await getBooking(getDb(), actor, (await params).id, now);
  if (!booking) notFound();
  return (
    <>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4"><BookingView b={booking} now={now} walk={walkMinutes(routerFromVilla(booking.host).distanceTo(booking.owner))} gateName={GATES[booking.gate].name} /></main>
      <Footer />
    </>
  );
}
