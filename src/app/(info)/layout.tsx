import Link from "next/link";
import type { ReactNode } from "react";
import { Footer, Logo } from "@/components/ui/Footer";

/** Open to everyone, logged in or not. */
export default function InfoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-2xl px-5 pt-4"><Link href="/" className="inline-flex min-h-11 items-center"><Logo /></Link></header>
      <div className="flex-1">{children}</div>
      <Footer />
    </div>
  );
}
