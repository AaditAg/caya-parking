"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import type { MapVilla } from "@/server/queries";
import type { Bay } from "@/lib/status";
import type { XY } from "@/lib/geometry";
import { PHASE_BOUNDS } from "@/data/landmarks";
import { Scenery } from "./Scenery";
import { VillaOutline, VillaShape } from "./VillaShape";
import { IconHome, IconMinus, IconPlus, IconReset } from "../ui/icons";

const W = 1230;
const H = 1180;
/** Below this many pixels per map unit, numbers would be too small to read, so availability is grouped. */
const DETAIL_AT = 0.78;
/** The narrowest villa is about 27 units wide, so this gives every villa a tap target over 44px. */
const HOME_ZOOM = 1.68;
const MAX_PPU = 6;

export interface VillaView { bay1: Bay; bay2: Bay; label: string; need: number; free: number; dim: boolean; suitable: boolean; selected: boolean }
export interface MapHandle {
  showPhase(phase: keyof typeof PHASE_BOUNDS): void;
  showVilla(id: number, focus?: boolean): void;
  showPoints(points: XY[]): void;
  /** Shows as many of the nearest places as fit while villas stay easy to tap. */
  showNearest(from: XY, places: XY[]): void;
}
interface Props {
  ref?: Ref<MapHandle>;
  villas: MapVilla[];
  views: Map<number, VillaView>;
  myVillaId: number | null;
  start: "home" | "caya" | "caya2" | "all";
  route?: XY[] | null;
  onSelect(id: number): void;
  /** Admin editor: dragging this villa moves it instead of the map. */
  editing?: { id: number; onMove(x: number, y: number): void };
}
interface Camera { k: number; x: number; y: number }
interface Group { key: string; x: number; y: number; free: number; needs: number; ids: number[] }

/** How much of the map's lower edge an open bottom sheet hides, in pixels. */
function covered(map: DOMRect): number {
  const sheet = document.getElementById("panel")?.getBoundingClientRect();
  if (!sheet || sheet.left >= map.right || sheet.width < map.width * 0.9) return 0;
  return Math.max(0, Math.min(map.height - 120, map.bottom - sheet.top));
}

/** With a sheet open, aims for the middle of what is left between the top controls and the sheet. */
const hiddenShift = (map: DOMRect) => {
  const hidden = covered(map);
  return hidden ? (hidden - 60) / 2 : 0;
};

/** Slides badges off the home pin, which floats 30px above my villa when zoomed out. */
function clearOfHome(groups: Group[], me: MapVilla | undefined, unitsPerPx: number): Group[] {
  if (!me) return groups;
  const hy = me.y - 30 * unitsPerPx;
  const min = 37 * unitsPerPx;
  return groups.map((g) => {
    const dx = g.x - me.x || 0.01;
    const dy = g.y - hy || 1;
    const d = Math.hypot(dx, dy);
    return d >= min ? g : { ...g, x: me.x + (dx / d) * min, y: hy + (dy / d) * min };
  });
}

function buildGroups(villas: MapVilla[], views: Map<number, VillaView>, minGap: number): Group[] {
  const clusters = new Map<string, { x: number; y: number; n: number; free: number; needs: number; ids: number[] }>();
  for (const v of villas) {
    const key = `${v.phase}-${v.cluster}`;
    const c = clusters.get(key) ?? { x: 0, y: 0, n: 0, free: 0, needs: 0, ids: [] };
    const view = views.get(v.id);
    c.x += v.x; c.y += v.y; c.n++; c.free += view?.free ?? 0; c.needs += view?.need ? 1 : 0; c.ids.push(v.id);
    clusters.set(key, c);
  }
  const groups = [...clusters.values()].filter((c) => c.free || c.needs).map((c) => ({ ...c, x: c.x / c.n, y: c.y / c.n }));
  // Merge neighbours until badges can't cover each other.
  for (;;) {
    let pair: [number, number] | null = null;
    let best = minGap;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const d = Math.hypot(groups[i].x - groups[j].x, groups[i].y - groups[j].y);
      if (d < best) { best = d; pair = [i, j]; }
    }
    if (!pair) break;
    const [a, b] = [groups[pair[0]], groups[pair[1]]];
    const n = a.n + b.n;
    groups[pair[0]] = { x: (a.x * a.n + b.x * b.n) / n, y: (a.y * a.n + b.y * b.n) / n, n, free: a.free + b.free, needs: a.needs + b.needs, ids: [...a.ids, ...b.ids] };
    groups.splice(pair[1], 1);
  }
  return groups.map((g) => ({ key: String(g.ids[0]), x: g.x, y: g.y, free: g.free, needs: g.needs, ids: g.ids }));
}

export function CommunityMap({ ref, villas, views, myVillaId, start, route, onSelect, editing }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const world = useRef<SVGGElement>(null);
  const pins = useRef<SVGGElement>(null);
  const cam = useRef<Camera>({ k: 1, x: 0, y: 0 });
  const frame = useRef(0);
  const ready = useRef(false);
  const [detail, setDetail] = useState(false);
  const [gap, setGap] = useState(150);
  const [roving, setRoving] = useState<number | null>(null);
  const byId = useMemo(() => new Map(villas.map((v) => [v.id, v])), [villas]);
  const tabId = roving ?? myVillaId ?? villas[0]?.id;

  /** CSS pixels per viewBox unit before zooming. */
  const base = useCallback(() => {
    const r = svg.current!.getBoundingClientRect();
    return { rect: r, s: Math.min(r.width / W, r.height / H) || 0.3 };
  }, []);

  const apply = useCallback((next: Camera) => {
    const { rect, s } = base();
    const k = Math.min(MAX_PPU / s, Math.max(0.95, next.k));
    // Keep the middle of the screen over the community.
    const cx = Math.min(W - 10, Math.max(10, (W / 2 - next.x) / next.k));
    const cy = Math.min(H + 160, Math.max(60, (H / 2 - next.y) / next.k));
    cam.current = { k, x: W / 2 - cx * k, y: H / 2 - cy * k };
    const { x, y } = cam.current;
    world.current?.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})`);
    const ppu = s * k;
    // Pins stay the same size on screen at every zoom level.
    pins.current?.querySelectorAll<SVGGElement>("[data-x]").forEach((el) => el.setAttribute("transform", `translate(${el.dataset.x} ${el.dataset.y}) scale(${(1 / ppu).toFixed(4)})`));
    svg.current!.dataset.zoom = ppu.toFixed(2);
    setDetail(ppu >= DETAIL_AT);
    if (rect.width) setGap(Math.round(62 / ppu / 12) * 12);
  }, [base]);

  const fly = useCallback((target: Camera) => {
    cancelAnimationFrame(frame.current);
    const from = cam.current;
    if (!ready.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply(target);
    const t0 = performance.now();
    const c0 = [(W / 2 - from.x) / from.k, (H / 2 - from.y) / from.k];
    const c1 = [(W / 2 - target.x) / target.k, (H / 2 - target.y) / target.k];
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 480);
      const e = 1 - (1 - p) ** 3;
      const k = from.k * (target.k / from.k) ** e;
      apply({ k, x: W / 2 - (c0[0] + (c1[0] - c0[0]) * e) * k, y: H / 2 - (c0[1] + (c1[1] - c0[1]) * e) * k });
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [apply]);

  /** Centres a point in the part of the map that isn't behind a bottom sheet. */
  const centreOn = useCallback((x: number, y: number, k: number) => {
    const { rect, s } = base();
    fly({ k, x: W / 2 - x * k, y: H / 2 - y * k - hiddenShift(rect) / s });
  }, [base, fly]);
  const fit = useCallback(([l, t, r, b]: readonly number[]) => {
    const { rect, s } = base();
    const k = Math.min(rect.width / (r - l), (rect.height - covered(rect)) / (b - t)) / s;
    centreOn((l + r) / 2, (t + b) / 2, k * 0.98);
  }, [base, centreOn]);
  const goVilla = useCallback((id: number) => {
    const v = byId.get(id);
    if (v) centreOn(v.x, v.y, Math.max(HOME_ZOOM / base().s, Math.min(cam.current.k, 3 / base().s)));
  }, [base, byId, centreOn]);

  /** Pixels per unit at which villas are comfortable to tap (on phones) or read (on larger screens). */
  const tapZoom = useCallback(() => (base().rect.width < 700 ? HOME_ZOOM : 1.1), [base]);
  const showNearest = useCallback((from: XY, places: XY[]) => {
    if (!places.length) return;
    const { rect, s } = base();
    const hidden = covered(rect);
    const room = [rect.width - 20, rect.height - (hidden ? hidden + 60 : 0)];
    const min = tapZoom();
    const box = (ps: XY[]) => {
      const xs = ps.map((p) => p[0]); const ys = ps.map((p) => p[1]);
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return { x: (l + r) / 2, y: (t + b) / 2, zoom: Math.min(room[0] / (r - l + 50), room[1] / (b - t + 60)) };
    };
    // Try starting from each place, closest first, and keep the view that fits the most of them.
    let shown: XY[] = [];
    for (const first of places) {
      const group = [first];
      for (const p of places) if (p !== first && box([...group, p]).zoom >= min) group.push(p);
      if (group.length > shown.length) shown = group;
    }
    if (box([...shown, from]).zoom >= min) shown = [...shown, from];
    const b = box(shown);
    centreOn(b.x, b.y, Math.min(Math.max(b.zoom, min), 2.2) / s);
  }, [base, centreOn, tapZoom]);

  useImperativeHandle(ref, () => ({
    showNearest,
    showPhase: (phase) => fit(PHASE_BOUNDS[phase]),
    showVilla(id, focus) {
      goVilla(id);
      if (focus) { setRoving(id); document.getElementById(`villa-${id}`)?.focus({ preventScroll: true }); }
    },
    showPoints(points) {
      const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
      fit([Math.min(...xs) - 70, Math.min(...ys) - 70, Math.max(...xs) + 70, Math.max(...ys) + 70]);
    },
  }), [fit, goVilla, showNearest]);

  const reset = useCallback(() => {
    const mine = myVillaId === null ? undefined : byId.get(myVillaId);
    if (start !== "home") fit(PHASE_BOUNDS[start]);
    else if (!mine) fit(PHASE_BOUNDS.all);
    // Phones open on the resident's villa; larger screens have room for their whole phase.
    else if (base().rect.width < 700) goVilla(mine.id);
    else fit(PHASE_BOUNDS[mine.phase]);
  }, [base, byId, fit, goVilla, myVillaId, start]);

  // First view, before paint. Later prop changes must not move the camera.
  useLayoutEffect(() => {
    if (ready.current) return;
    reset();
    ready.current = true;
  }, [reset]);
  // Re-apply after any render, because new pins need a size.
  useLayoutEffect(() => apply(cam.current));

  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(frame.current);
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    };
    const zoomAt = (cx: number, cy: number, f: number) => {
      const { rect, s } = base();
      const px = (cx - rect.left - rect.width / 2) / s + W / 2;
      const py = (cy - rect.top - rect.height / 2) / s + H / 2;
      const c = cam.current;
      const k = Math.min(MAX_PPU / s, Math.max(0.95, c.k * f));
      apply({ k, x: px - ((px - c.x) / c.k) * k, y: py - ((py - c.y) / c.k) * k });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(() => apply(cam.current));
    resize.observe(el);
    return () => { el.removeEventListener("wheel", wheel); resize.disconnect(); cancelAnimationFrame(frame.current); };
  }, [apply, base]);

  // Drag, pinch and tap
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; x: number; y: number; cam: Camera; dist: number; edit: boolean } | null>(null);
  const begin = (edit: boolean) => {
    const p = [...pointers.current.values()];
    const mid = { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length };
    gesture.current = { ...mid, moved: gesture.current?.moved ?? false, cam: cam.current, dist: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, edit };
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(frame.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = null;
    const hit = (e.target as Element).closest("[data-villa]");
    begin(!!editing && Number(hit?.getAttribute("data-villa")) === editing.id);
  };
  const onPointerMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pointers.current.values()];
    const mx = p.reduce((s, q) => s + q.x, 0) / p.length;
    const my = p.reduce((s, q) => s + q.y, 0) / p.length;
    if (!g.moved && p.length === 1 && Math.hypot(mx - g.x, my - g.y) < 7) return;
    if (!g.moved) {
      g.moved = true;
      // Capture only once it is really a drag, so taps still reach the villa.
      svg.current!.setPointerCapture(e.pointerId);
    }
    const { rect, s } = base();
    const toView = (x: number, y: number) => [(x - rect.left - rect.width / 2) / s + W / 2, (y - rect.top - rect.height / 2) / s + H / 2];
    if (g.edit && editing) {
      const [vx, vy] = toView(mx, my);
      editing.onMove((vx - cam.current.x) / cam.current.k, (vy - cam.current.y) / cam.current.k);
      return;
    }
    const f = g.dist && p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / g.dist : 1;
    const k = Math.min(MAX_PPU / s, Math.max(0.95, g.cam.k * f));
    const [sx, sy] = toView(g.x, g.y);
    const [tx, ty] = toView(mx, my);
    apply({ k, x: tx - ((sx - g.cam.x) / g.cam.k) * k, y: ty - ((sy - g.cam.y) / g.cam.k) * k });
  };
  const suppressClick = useRef(false);
  const onPointerEnd = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) return begin(false);
    suppressClick.current = gesture.current?.moved ?? false;
    gesture.current = null;
  };

  const activate = (target: Element) => {
    const group = target.closest("[data-group]");
    if (group) {
      const vs = group.getAttribute("data-group")!.split(",").map((id) => byId.get(Number(id))!);
      const active = vs.filter((v) => views.get(v.id)?.free || views.get(v.id)?.need);
      const [cx, cy] = [Number(group.getAttribute("data-x")), Number(group.getAttribute("data-y"))];
      const near = active.map((v): XY => [v.x, v.y]).sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
      showNearest(near[0], near);
      return;
    }
    const id = Number(target.closest("[data-villa]")?.getAttribute("data-villa"));
    if (!id) return;
    setRoving(id);
    onSelect(id);
  };
  const zoomBy = (f: number) => {
    const c = cam.current;
    fly({ k: c.k * f, x: W / 2 - (W / 2 - c.x) * f, y: H / 2 - (H / 2 - c.y) * f });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") return zoomBy(1.5);
    if (e.key === "-") return zoomBy(1 / 1.5);
    if (e.key === "0") return reset();
    const el = e.target as Element;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); return activate(el); }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = byId.get(Number(el.getAttribute("data-villa")));
    if (!dir || !from) return;
    e.preventDefault();
    // The nearest villa that is mostly in the direction pressed.
    let best: MapVilla | undefined; let score = Infinity;
    for (const v of villas) {
      const along = (v.x - from.x) * dir[0] + (v.y - from.y) * dir[1];
      const across = Math.abs((v.x - from.x) * dir[1]) + Math.abs((v.y - from.y) * dir[0]);
      if (v.id === from.id || along < 4 || across > along * 1.5) continue;
      if (along + across * 2 < score) { score = along + across * 2; best = v; }
    }
    if (!best) return;
    setRoving(best.id);
    document.getElementById(`villa-${best.id}`)?.focus({ preventScroll: true });
    const { s, rect } = base(); const c = cam.current;
    const sx = Math.abs((best.x * c.k + c.x - W / 2) * s); const sy = Math.abs((best.y * c.k + c.y - H / 2) * s);
    if (sx > rect.width / 2 - 60 || sy > rect.height / 2 - 60 || !detail) goVilla(best.id);
  };

  const me = myVillaId === null ? undefined : byId.get(myVillaId);
  const groups = useMemo(() => (detail ? [] : clearOfHome(buildGroups(villas, views, gap), me, gap / 62)), [detail, gap, me, villas, views]);
  const needPins = detail ? villas.filter((v) => views.get(v.id)?.need) : [];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dfe6cf]">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className={`community-map h-full w-full touch-none select-none ${detail ? "near" : "far"}`}
        role="group"
        aria-label="Map of Caya and Caya II. Use the arrow keys to move between villas, Enter to open one, and plus or minus to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={(e) => { if (!suppressClick.current) activate(e.target as Element); suppressClick.current = false; }}
        onKeyDown={onKeyDown}
      >
        <g ref={world}>
          <Scenery />
          {villas.map((v) => {
            const s = views.get(v.id)!;
            return <VillaShape key={v.id} id={v.id} number={v.number} x={v.x} y={v.y} rotation={v.rotation} frontage={v.frontage} rear={v.rear} depth={v.depth} bay1={s.bay1} bay2={s.bay2} label={s.label} mine={v.id === myVillaId} dim={s.dim} selected={s.selected} tabbable={v.id === tabId} />;
          })}
          <g aria-hidden="true" pointerEvents="none">
            {villas.map((v) => {
              const s = views.get(v.id)!;
              const kind = s.selected ? "selected" : v.id === myVillaId ? "mine" : s.suitable ? "suitable" : null;
              return kind && <VillaOutline key={v.id} v={v} kind={kind} />;
            })}
          </g>
          {route && route.length > 1 && (
            <g aria-hidden="true" pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={`M${route.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}`} stroke="#fff" strokeWidth="8" />
              <path className="walk-route" data-testid="walk-route" d={`M${route.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}`} stroke="#2563b8" strokeWidth="4" strokeDasharray="1 8" />
            </g>
          )}
          <g ref={pins}>
            {needPins.map((v) => (
              <g key={`n${v.id}`} data-x={v.x} data-y={v.y} data-villa={v.id} aria-hidden="true" className={views.get(v.id)!.dim ? "pin dim" : "pin"}>
                <path d="M-33-46h66a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H6L0-10l-6-8h-27a8 8 0 0 1-8-8v-12a8 8 0 0 1 8-8z" fill="#7a3416" stroke="#fff" strokeWidth="1.5" />
                <text y="-31.5" textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" fill="#fff">Needs {views.get(v.id)!.need}</text>
              </g>
            ))}
            {groups.map((g) => (
              <g key={g.key} data-x={g.x} data-y={g.y} data-group={g.ids.join(",")} role="button" tabIndex={0} className="badge" aria-label={`${g.free} spaces available${g.needs ? ` and ${g.needs} villa${g.needs === 1 ? "" : "s"} needing parking` : ""} in this area. Zoom in.`}>
                <circle r="25" fill="transparent" />
                <circle r="22" fill={g.free ? "#1f5b42" : "#7a3416"} stroke="#fff" strokeWidth="2" />
                <text y="-4" textAnchor="middle" dominantBaseline="central" fontSize="16" fontWeight="750" fill="#fff">{g.free || g.needs}</text>
                <text y="10" textAnchor="middle" dominantBaseline="central" fontSize="10" fontWeight="600" fill="#fff">{g.free ? "free" : g.needs === 1 ? "need" : "needs"}</text>
                {!!g.free && !!g.needs && (
                  <g transform="translate(17 -17)"><circle r="9" fill="#7a3416" stroke="#fff" strokeWidth="1.5" /><text textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="#fff">{g.needs}</text></g>
                )}
              </g>
            ))}
            {me && (
              <g data-x={me.x} data-y={me.y} data-villa={me.id} aria-hidden="true" className="home-pin">
                <g transform={`translate(0 ${detail ? -48 : -30})`}>
                  <path d="M-6 11L0 27 6 11Z" fill="#1f5b42" />
                  <circle r="14" fill="#fff" stroke="#1f5b42" strokeWidth="2.5" />
                  <path d="M-7 0L0-6.5 7 0M-4.8-1.5V6h9.6V-1.5" fill="none" stroke="#1f5b42" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              </g>
            )}
          </g>
        </g>
      </svg>
      <div className="absolute right-2 bottom-2 flex overflow-hidden md:flex-col rounded-xl border border-line bg-paper shadow-sm">
        <button type="button" className="map-button" aria-label="Zoom in" onClick={() => zoomBy(1.6)}><IconPlus /></button>
        <button type="button" className="map-button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.6)}><IconMinus /></button>
        <button type="button" className="map-button" aria-label="Reset the map" onClick={reset}><IconReset /></button>
        {myVillaId !== null && <button type="button" className="map-button" aria-label="Find my villa" onClick={() => goVilla(myVillaId)}><IconHome /></button>}
      </div>
    </div>
  );
}
