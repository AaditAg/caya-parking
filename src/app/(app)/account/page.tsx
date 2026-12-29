import type { Metadata } from "next";
import { AccountForms } from "@/components/AccountForms";
import { Footer } from "@/components/ui/Footer";
import { getDb } from "@/db/client";
import { villaNumber } from "@/server/core";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const a = await requireActor();
  const villa = a.villaId === null ? "Admin, no villa" : `Villa ${await villaNumber(getDb(), a.villaId)}`;
  return (
    <>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6"><AccountForms name={a.name} email={a.email} mobile={a.mobile} villa={villa} /></main>
      <Footer />
    </>
  );
}
