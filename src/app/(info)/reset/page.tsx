import type { Metadata } from "next";
import { ResetForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-sm px-5 py-6">
      <h1 className="mb-5 text-2xl font-bold">Choose a new password</h1>
      <ResetForm />
    </main>
  );
}
