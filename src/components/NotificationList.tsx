"use client";

import { useRouter } from "next/navigation";
import { emailNeedsAction, markReadAction, muteNeedsAction } from "@/server/actions";
import { formatDay, formatTime } from "@/lib/time";
import { ErrorNote, useAction } from "./ui/forms";

interface Item { id: string; title: string; body: string; link: string; readAt: number | null; createdAt: number }

export function NotificationList({ items, muted, emailed, now }: { items: Item[]; muted: boolean; emailed: boolean; now: number }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const open = async (n: Item) => {
    if (!n.readAt) await run(() => markReadAction(n.id));
    router.push(n.link);
    router.refresh();
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Notifications</h1>
        {items.some((n) => !n.readAt) && <button type="button" className="btn-quiet" disabled={busy} onClick={() => run(() => markReadAction(null), () => router.refresh())}>Mark all as read</button>}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="card space-y-3">
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-green" checked={!muted} disabled={busy} onChange={(e) => run(() => muteNeedsAction(!e.target.checked), () => router.refresh())} />
        <span><strong>Tell me when a neighbour needs parking</strong><br /><span className="text-sm text-muted">You&apos;ll always hear about your own offers and bookings.</span></span>
      </label>
      <label className={`flex items-start gap-3 ${muted ? "opacity-50" : ""}`}>
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-green" checked={emailed && !muted} disabled={busy || muted} onChange={(e) => run(() => emailNeedsAction(e.target.checked), () => router.refresh())} />
        <span><strong>Email me about those posts too</strong><br /><span className="text-sm text-muted">Requests sent to your villa are always emailed.</span></span>
      </label>
      </div>
      {items.length === 0 ? <p className="card text-muted">Nothing yet. We&apos;ll tell you here when a neighbour asks, offers or replies.</p> : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <button type="button" className={`card w-full text-left hover:bg-sand ${n.readAt ? "" : "border-l-4 border-l-green"}`} onClick={() => open(n)}>
                <span className="flex items-baseline justify-between gap-3"><strong>{n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</strong><span className="shrink-0 text-xs text-muted">{formatDay(n.createdAt, now)}, {formatTime(n.createdAt)}</span></span>
                <span className="text-[15px] text-muted">{n.body}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
