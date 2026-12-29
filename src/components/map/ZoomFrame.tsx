"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { IconMinus, IconPlus } from "../ui/icons";

/** Screen pixels per map unit at which a villa number is big enough to read. */
const READABLE = 0.62;
const CLOSEST = 2.4;

/**
 * Lets a still map be enlarged and dragged with ordinary scrolling. `size` is how many map units it shows across,
 * and `focus` is the spot to zoom towards first, as a fraction of the width and height.
 */
export function ZoomFrame({ size, focus, children }: { size: number; focus: { x: number; y: number }; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const centre = useRef(focus);
  /** Where the last zoom left the map. Near an edge that is short of `centre`, which must not count as a drag. */
  const placed = useRef({ left: 0, top: 0 });
  const [zoom, setZoom] = useState(1);
  const fit = 340 / size;
  const max = Math.max(2, CLOSEST / fit);
  const change = (by: number) => {
    const el = box.current!;
    const dragged = Math.abs(el.scrollLeft - placed.current.left) > 2 || Math.abs(el.scrollTop - placed.current.top) > 2;
    if (dragged) centre.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight };
    setZoom(Math.min(max, Math.max(1, zoom * by)));
  };
  // Keep the same spot in the middle after the size changes.
  useLayoutEffect(() => {
    const el = box.current!;
    el.scrollTo({ left: centre.current.x * el.scrollWidth - el.clientWidth / 2, top: centre.current.y * el.scrollHeight - el.clientHeight / 2, behavior: "instant" });
    placed.current = { left: el.scrollLeft, top: el.scrollTop };
  }, [zoom]);
  const readable = fit * zoom >= READABLE;
  return (
    <div className="space-y-2">
      <div ref={box} className="aspect-square w-full overflow-auto rounded-2xl border border-line" tabIndex={0} role="group" aria-label="Map. Scroll to move around when zoomed in.">
        <div className={readable ? "" : "far-numbers"} style={{ width: `${zoom * 100}%`, "--z": 1 / zoom } as CSSProperties}>{children}</div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{readable ? (zoom > 1 ? "Drag the map to follow the route." : "") : "Zoom in to see every villa number."}</p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn-quiet px-3 disabled:opacity-40" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => change(1 / 1.7)}><IconMinus /></button>
          <button type="button" className="btn-quiet px-3 disabled:opacity-40" aria-label="Zoom in" disabled={zoom >= max} onClick={() => change(1.7)}><IconPlus /></button>
        </div>
      </div>
    </div>
  );
}
