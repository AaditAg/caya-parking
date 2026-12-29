import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/AuthForms";
import { Logo } from "@/components/ui/Footer";

export const metadata: Metadata = { title: "Register" };

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-sm px-5 py-8">
      <Link href="/" className="inline-flex min-h-11 items-center"><Logo /></Link>
      <h1 className="mt-5 mb-5 text-2xl font-bold">Join your neighbours</h1>
      <RegisterForm />
    </main>
  );
}
