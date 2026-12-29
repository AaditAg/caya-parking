import type { Metadata } from "next";
import Link from "next/link";
import { ParkingDashboard } from "@/components/ParkingDashboard";
import { Footer } from "@/components/ui/Footer";
import { getDb } from "@/db/client";
import { villaNumber } from "@/server/core";
import { getDashboard } from "@/server/queries";
import { requireActor } from "@/server/session";
import { serverNow } from "@/server/clock";

export const metadata: Metadata = { title: "My Parking" };

export default async function ParkingPage() {
  const actor = await requireActor();
  if (actor.villaId === null) {
    return <main className="mx-auto max-w-xl px-4 py-10"><h1 className="text-2xl font-bold">My Parking</h1><p className="card mt-4">Your admin account isn&apos;t linked to a villa, so there&apos;s nothing to share. <Link className="link" href="/map">See the map</Link></p></main>;
  }
  const now = serverNow();
  return (
    <>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6"><ParkingDashboard d={await getDashboard(getDb(), actor, now)} now={now} villa={await villaNumber(getDb(), actor.villaId)} /></main>
      <Footer />
    </>
  );
}
