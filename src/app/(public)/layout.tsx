import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getActor } from "@/server/session";
import { Footer } from "@/components/ui/Footer";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  if (await getActor()) redirect("/map");
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1">{children}</div>
      <Footer />
    </div>
  );
}
