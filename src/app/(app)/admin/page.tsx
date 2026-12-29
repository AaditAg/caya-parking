import type { Metadata } from "next";
import { AdminPanel } from "@/components/AdminPanel";
import { Footer } from "@/components/ui/Footer";
import { getDb } from "@/db/client";
import { getAdminData } from "@/server/admin";
import { serverNow } from "@/server/clock";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const actor = await requireAdmin();
  const now = serverNow();
  return (
    <>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6"><AdminPanel d={await getAdminData(getDb(), actor)} now={now} /></main>
      <Footer />
    </>
  );
}
