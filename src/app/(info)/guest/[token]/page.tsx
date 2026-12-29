import type { Metadata } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { GuestMap, GuestMapBase } from "@/components/map/GuestMap";
import { IconCar, IconWalk } from "@/components/ui/icons";
import { getDb } from "@/db/client";
import { GATES, routerFrom, routerFromVilla, walkMinutes } from "@/lib/graph";
import { PHASE_NAMES, spacesLabel } from "@/lib/labels";
import { formatDay, formatTime, formatWindow } from "@/lib/time";
import { serverNow } from "@/server/clock";
import { getGuestView } from "@/server/queries";

/** Says nothing about the booking, because chat apps show this as a preview. */
export const metadata: Metadata = { title: "Parking for your visit", description: "Where to park, and the walk to your host." };

const Step = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => (
  <section className="mt-7 space-y-3"><h2 className="flex items-center gap-2 text-lg font-bold">{icon} {title}</h2>{children}</section>
);

export default async function GuestPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const now = serverNow();
  const v = await getGuestView(getDb(), (await params).token, now);
  if (!v) return (
    <main className="mx-auto w-full max-w-xl px-5 py-6">
      <h1 className="text-2xl font-bold">This link no longer works</h1>
      <p className="mt-3">The visit may be over, or the booking may have changed. Please ask your host for an up-to-date link.</p>
    </main>
  );
  const gate = GATES[v.gate];
  const walk = routerFromVilla(v.parking);
  const park = { at: [v.parking.x, v.parking.y] as [number, number], villa: v.parking, label: `Park: villa ${v.parking.number}`, color: "#2563b8" };
  const host = { at: [v.destination.x, v.destination.y] as [number, number], villa: v.destination, label: `Your host: villa ${v.destination.number}`, color: "#1f5b42" };
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-6">
      <GuestMapBase villas={v.others} />
      <h1 className="text-2xl font-bold">Park at villa {v.parking.number}</h1>
      <p className="mt-1 text-lg">Then walk to your host at villa {v.destination.number}, about {walkMinutes(walk.distanceTo(v.destination))} min away.</p>
      <div className="card mt-4 space-y-1">
        <p className="font-bold">{formatWindow(v.startAt, v.endAt, now)}</p>
        <p>{spacesLabel(v.spaces)} on the driveway. Please move your car by <strong>{formatTime(v.endAt)}, {formatDay(v.endAt, now)}</strong>.</p>
        {v.note && <p>Owner&apos;s note: “{v.note}”</p>}
      </div>
      <Step icon={<IconCar />} title="Drive in and park">
        <p>Use the <strong>{gate.name}</strong>. Villa {v.parking.number} is in {PHASE_NAMES[v.parking.phase]}.</p>
        <GuestMap title={`Drive from the ${gate.name} to villa ${v.parking.number}`} route={routerFrom(gate.point, true).pathTo(v.parking)} from={{ at: gate.point, label: v.gate === "caya" ? "Caya gate" : "Caya II gate", color: "#6b4f1d" }} to={park} focus={park.at} />
      </Step>
      <Step icon={<IconWalk />} title="Walk to your host">
        <p>Villa {v.destination.number} is in {PHASE_NAMES[v.destination.phase]}. Take the same way back to your car.</p>
        <GuestMap title={`Walk from villa ${v.parking.number} to villa ${v.destination.number}`} route={walk.pathTo(v.destination)} from={park} to={host} focus={park.at} />
      </Step>
      <p className="mt-5 text-sm text-muted">The maps are drawings and walking times are estimates. If you get stuck, call your host.</p>
    </main>
  );
}
