import type { ReactNode } from "react";
import { after } from "next/server";
import { getDb } from "@/db/client";
import { unreadCount } from "@/server/queries";
import { maybeMaintain } from "@/server/maintenance";
import { requireActor } from "@/server/session";
import { Header } from "@/components/Header";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  after(() => maybeMaintain(getDb()));
  return (
    <div className="flex min-h-dvh flex-col">
      <Header unread={await unreadCount(getDb(), actor)} admin={actor.role === "admin"} />
      {children}
    </div>
  );
}
