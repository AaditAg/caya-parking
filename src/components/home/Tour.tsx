"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { tourSeenAction } from "@/server/actions";

interface Step { target?: string; title: string; text: string }
interface Box { left: number; top: number; width: number; height: number }

const GAP = 14;
const steps = (villaId: number | null): Step[] => [
  { title: "Welcome to Caya Parking", text: "Borrow a neighbour's parking space when guests come over, and lend yours when it's free. Here's a quick look around." },
  { target: villaId === null ? undefined : `#villa-${villaId}`, title: villaId === null ? "Tap any villa" : "This is your villa", text: "Green spaces on the map are free to borrow. Tap any villa to request a space, or to ask that neighbour privately." },
  ...(villaId === null ? [] : [
    { target: "[data-tour=need]", title: "Guests coming over?", text: "Say when and how many spaces. Pick the closest free ones, or post to everyone and let neighbours offer." },
    { target: "[data-tour=offer]", title: "Got a space to spare?", text: "Choose one or two spaces and the hours they're free. You approve every request." },
  ]),
  { target: "header a[href='/parking']", title: "Everything in one place", text: "My Parking is where you answer requests and find your bookings. Open a booking to send your guests a map of where to park." },
  { target: "header a[href='/notifications']", title: "You'll hear from us", text: "New requests and answers show up here, and we email you about the ones for your villa. That's it, you're ready!" },
];

/** Dims the screen and points at the real buttons. Shown once per person, and again from the Account page. */
export function Tour({ villaId }: { villaId: number | null }) {
  const [all] = useState(() => steps(villaId));
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(true);
  const [box, setBox] = useState<Box | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const id = useId();
  const step = all[at];
  const last = at === all.length - 1;

  const measure = useCallback(() => {
    const r = step.target ? document.querySelector(step.target)?.getBoundingClientRect() : undefined;
    // Something scrolled out of view, or missing, is simply not pointed at.
    const seen = r && r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
    setBox(seen ? { left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12 } : null);
  }, [step]);
  useLayoutEffect(() => {
    if (!open) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    const frame = window.requestAnimationFrame(measure);
    next.current?.focus();
    // The map settles into place just after the page opens.
    const settle = window.setTimeout(measure, 400);
    window.addEventListener("resize", measure);
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(settle); window.removeEventListener("resize", measure); };
  }, [measure, open]);
  useEffect(() => () => dialog.current?.close(), []);

  const finish = () => {
    setOpen(false);
    window.history.replaceState(null, "", "/map");
    // If this can't be saved, the worst that happens is seeing the tour once more.
    void tourSeenAction().catch(() => {});
  };
  if (!open) return null;
  const below = box ? box.top + box.height / 2 < window.innerHeight / 2 : false;
  const place = !box ? { top: "50%", transform: "translateY(-50%)" } : below ? { top: box.top + box.height + GAP } : { bottom: window.innerHeight - box.top + GAP };
  return (
    <dialog ref={dialog} aria-labelledby={`${id}t`} aria-describedby={`${id}d`} data-testid="tour" className="tour fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent" onCancel={(e) => { e.preventDefault(); finish(); }}>
      {box ? <div className="tour-light pointer-events-none absolute rounded-2xl" style={box} /> : <div className="absolute inset-0 bg-[#1b261fb8]" />}
      <div className="absolute inset-x-4 mx-auto max-w-sm rounded-2xl bg-paper p-5 text-ink shadow-xl" style={place}>
        <div className="mb-3 flex gap-1.5" role="img" aria-label={`Step ${at + 1} of ${all.length}`}>
          {all.map((s, i) => <span key={s.title} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-green" : "bg-[#e4dac4]"}`} />)}
        </div>
        <h2 id={`${id}t`} className="text-lg font-bold">{step.title}</h2>
        <p id={`${id}d`} className="mt-1 text-muted">{step.text}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          {last ? <span /> : <button type="button" className="link min-h-11 px-1" onClick={finish}>Skip</button>}
          <div className="flex gap-2">
          {at > 0 && <button type="button" className="btn-quiet" onClick={() => setAt(at - 1)}>Back</button>}
          <button ref={next} type="button" className="btn-main" onClick={() => (last ? finish() : setAt(at + 1))}>{at === 0 ? "Show me" : last ? "Get started" : "Next"}</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
