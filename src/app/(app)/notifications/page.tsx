import type { Metadata } from "next";
import { NotificationList } from "@/components/NotificationList";
import { Footer } from "@/components/ui/Footer";
import { getDb } from "@/db/client";
import { serverNow } from "@/server/clock";
import { listNotifications } from "@/server/queries";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const actor = await requireActor();
  return (
    <>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6"><NotificationList items={await listNotifications(getDb(), actor)} muted={actor.muteNeeds} emailed={actor.emailNeeds} now={serverNow()} /></main>
      <Footer />
    </>
  );
}
