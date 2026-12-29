"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconBell, IconCar, IconMap, IconSettings, IconUser } from "./ui/icons";
import { Logo } from "./ui/Footer";

export function Header({ unread, admin }: { unread: number; admin: boolean }) {
  const path = usePathname();
  const [live, setLive] = useState<{ base: number; n: number } | null>(null);
  // A fresh page load always wins over an older poll.
  const count = live && live.base === unread ? live.n : unread;
  useEffect(() => {
    const check = async () => {
      if (document.hidden) return;
      const r = await fetch("/api/unread").catch(() => null);
      if (r?.ok) setLive({ base: unread, n: ((await r.json()) as { unread: number }).unread });
    };
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, [unread]);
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
        {item("/parking", "My Parking", <IconCar />)}
        {item("/notifications", count ? `Notifications, ${count} unread` : "Notifications", (
          <span className="relative"><IconBell />{count > 0 && <span className="absolute -top-2 left-2.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-clay px-1 text-[11px] font-bold text-white">{count > 99 ? "99+" : count}</span>}</span>
        ))}
        {admin && item("/admin", "Admin", <IconSettings />)}
        {item("/account", "Account", <IconUser />)}
      </nav>
    </header>
  );
}
