"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { leaveTo } from "@/lib/leave";
import { IconBell, IconMap, IconParking, IconSettings, IconUser } from "./ui/icons";
import { Logo } from "./ui/Footer";

const OFTEN = 4_000;
/** Once nobody has touched the page for a while, there is no hurry. */
const SELDOM = 30_000;
const IDLE_AFTER = 5 * 60_000;

/** The map loads its own data, so it listens for this instead of being refreshed as a page. */
export const CHANGED = "caya:changed";

/** Keeps the open page up to date while it is on screen, and does nothing while it is hidden. */
function useLivePage(unread: number, version: number) {
  const router = useRouter();
  const path = usePathname();
  const seen = useRef(version);
  const [live, setLive] = useState<{ base: number; n: number } | null>(null);
  useEffect(() => {
    seen.current = Math.max(seen.current, version);
    let timer = 0;
    let busy = false;
    let touched = Date.now();
    let stopped = false;
    const check = async () => {
      window.clearTimeout(timer);
      if (busy || stopped || document.hidden) return;
      busy = true;
      const r = await fetch("/api/pulse", { cache: "no-store" }).catch(() => null);
      busy = false;
      if (stopped) return;
      if (r?.status === 401) return leaveTo("/login");
      if (r?.ok) {
        const pulse = (await r.json()) as { unread: number; version: number };
        if (stopped) return;
        setLive({ base: unread, n: pulse.unread });
        if (pulse.version !== seen.current) {
          seen.current = pulse.version;
          if (path === "/map") window.dispatchEvent(new Event(CHANGED));
          else router.refresh();
        }
      }
      timer = window.setTimeout(check, Date.now() - touched > IDLE_AFTER ? SELDOM : OFTEN);
    };
    const touch = () => {
      const idle = Date.now() - touched > IDLE_AFTER;
      touched = Date.now();
      if (idle) void check();
    };
    const show = () => { if (!document.hidden) { touched = Date.now(); void check(); } };
    timer = window.setTimeout(check, OFTEN);
    document.addEventListener("visibilitychange", show);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", show);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [path, router, unread, version]);
  // A fresh page load always wins over an older check.
  return live && live.base === unread ? live.n : unread;
}

export function Header({ unread, version, admin }: { unread: number; version: number; admin: boolean }) {
  const path = usePathname();
  const count = useLivePage(unread, version);
  const item = (href: string, label: string, icon: React.ReactNode) => (
    <Link href={href} aria-label={label} aria-current={path.startsWith(href) ? "page" : undefined} className="relative flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-semibold hover:bg-sand aria-[current=page]:bg-green-soft aria-[current=page]:text-green">
      {icon}<span className="hidden md:inline">{label.split(",")[0]}</span>
    </Link>
  );
  return (
    <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-line bg-paper pr-1.5 pl-3 md:px-4">
      <Link href="/map" className="flex min-h-11 items-center" aria-label="Caya Parking, home"><span className="max-[360px]:hidden"><Logo /></span></Link>
      <nav aria-label="Main" className="flex">
        {item("/map", "Map", <IconMap />)}
        {item("/parking", "My Parking", <IconParking />)}
        {item("/notifications", count ? `Notifications, ${count} unread` : "Notifications", (
          <span className="relative"><IconBell />{count > 0 && <span className="absolute -top-2 left-2.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-clay px-1 text-[11px] font-bold text-white">{count > 99 ? "99+" : count}</span>}</span>
        ))}
        {admin && item("/admin", "Admin", <IconSettings />)}
        {item("/account", "Account", <IconUser />)}
      </nav>
    </header>
  );
}
