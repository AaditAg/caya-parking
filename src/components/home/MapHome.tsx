"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { MapData } from "@/server/queries";
import { alreadyAsked, baysAt, describeVilla, freeAt, matchOffers, needAt } from "@/lib/status";
import { routerFromVilla } from "@/lib/graph";
import { CHANGED } from "../Header";
import { leaveTo } from "@/lib/leave";
import { spacesLabel } from "@/lib/labels";
import { formatWindow, type Preset } from "@/lib/time";
import { CommunityMap, type MapHandle, type VillaView } from "../map/CommunityMap";
import { BayShape } from "../map/VillaShape";
import { IconClose, IconList, IconMap, IconSearch } from "../ui/icons";
import { quickWindows, toWindow, windowProblem } from "../WindowPicker";
import { allocate, FindPanel, type FindState, type RankedMatch } from "./FindPanel";
import { ListView, type PhaseChoice } from "./ListView";
import { TimeBar } from "./TimeBar";
import { VillaPanel } from "./VillaPanel";

type Panel = { kind: "villa"; id: number; offer?: boolean } | { kind: "find" } | null;
const PHASES: [PhaseChoice, string][] = [["all", "All"], ["caya", "Caya"], ["caya2", "Caya II"]];

export function MapHome({ initial, open, routeTo }: { initial: MapData; open: Panel; routeTo: number | null }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(initial.now);
  const [picked, setPicked] = useState<number | null>(null);
  const [preset, setPreset] = useState<Preset | null>("now");
  const [panel, setPanel] = useState<Panel>(open);
  const [view, setView] = useState<"map" | "list">("map");
  const me = useMemo(() => data.villas.find((v) => v.id === data.myVillaId), [data]);
  const [phase, setPhase] = useState<PhaseChoice>(me?.phase ?? "all");
  const [find, setFind] = useState<FindState>({ step: "ask", spaces: 2, window: quickWindows(initial.now)[0].value, chosen: [] });
  const [routeVilla, setRouteVilla] = useState<number | null>(routeTo);
  const [toast, setToast] = useState("");
  const [problem, setProblem] = useState("");
  const [offline, setOffline] = useState(false);
  const [legend, setLegend] = useState(false);
  const map = useRef<MapHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const t = Math.max(picked ?? now, now);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/map", { cache: "no-store" });
      if (r.status === 401) return leaveTo("/login");
      if (!r.ok) throw new Error();
      const next = (await r.json()) as MapData;
      setData(next);
      setNow(next.now);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    const poll = () => { if (!document.hidden) void refresh(); };
    // Changes arrive at once. The slower timer keeps "now" moving along.
    const timer = setInterval(poll, 30_000);
    window.addEventListener(CHANGED, poll);
    document.addEventListener("visibilitychange", poll);
    return () => { clearInterval(timer); window.removeEventListener(CHANGED, poll); document.removeEventListener("visibilitychange", poll); };
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const router = useMemo(() => (me ? routerFromVilla(me) : null), [me]);
  const walks = useMemo(() => new Map(data.villas.map((v) => [v.id, router ? router.distanceTo(v) : 0])), [data.villas, router]);
  const finding = panel?.kind === "find" && find.step === "choose";
  const matches = useMemo<RankedMatch[]>(() => {
    if (!finding || windowProblem(find.window, now)) return [];
    const w = toWindow(find.window, now);
    return matchOffers(data, w).map((m) => ({ ...m, walk: walks.get(m.villa.id) ?? 0, asked: alreadyAsked(data, m.villa.id, w) })).sort((a, b) => a.walk - b.walk);
  }, [data, find.window, finding, now, walks]);
  // While choosing, the map shows the time that was asked for, not the time bar.
  const time = finding && find.window.start && find.window.end ? toWindow(find.window, now).startAt : t;
  const openId = panel?.kind === "villa" ? panel.id : null;
  const suitable = useMemo(() => new Set(matches.map((m) => m.villa.id)), [matches]);
  const views = useMemo(() => new Map<number, VillaView>(data.villas.map((v) => {
    const bays = baysAt(data, v.id, time);
    const need = needAt(data, v.id, time);
    const mine = v.id === data.myVillaId;
    return [v.id, {
      bay1: bays[0], bay2: bays[1], label: describeVilla(v, bays, need, mine), need: finding || !need ? 0 : need.spaces - need.filled,
      free: finding ? (matches.find((m) => m.villa.id === v.id)?.free ?? 0) : mine ? 0 : freeAt(data, v.id, time),
      dim: finding && !suitable.has(v.id) && !mine, suitable: finding && suitable.has(v.id), selected: finding ? find.chosen.includes(v.id) : v.id === openId,
    }];
  })), [data, find.chosen, finding, matches, openId, suitable, time]);
  const route = useMemo(() => {
    const target = routeVilla === null ? undefined : data.villas.find((v) => v.id === routeVilla);
    return target && router ? router.pathTo(target) : null;
  }, [data.villas, routeVilla, router]);

  useEffect(() => {
    if (route) map.current?.showPoints(route);
    // Only when a route is first shown, not on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeVilla]);
  const panelKey = panel ? `${panel.kind}-${panel.kind === "villa" ? panel.id : find.step}` : "";
  useEffect(() => {
    if (!panelKey) return;
    heading.current?.focus({ preventScroll: true });
    if (scroller.current) scroller.current.scrollTop = 0;
    // Move the map once the panel is in place, so the chosen spot isn't hidden behind it.
    if (openId !== null) map.current?.showVilla(openId);
    else if (finding && me) map.current?.showNearest([me.x, me.y], matches.slice(0, 8).map((m) => [m.villa.x, m.villa.y]));
    // Only when the panel changes, never on a background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelKey]);

  const close = useCallback(() => {
    setToast("");
    setPanel(null);
    if (panel?.kind === "villa") document.getElementById(`villa-${panel.id}`)?.focus({ preventScroll: true });
  }, [panel]);
  const toggle = (id: number) => {
    if (find.chosen.includes(id)) return setFind({ ...find, chosen: find.chosen.filter((x) => x !== id) });
    const m = matches.find((x) => x.villa.id === id);
    if (!m || m.asked) return;
    if (allocate(find, matches).reduce((n, a) => n + a.spaces, 0) >= find.spaces) return setToast(`You've already chosen all ${find.spaces}. Untick one to swap.`);
    setFind({ ...find, chosen: [...find.chosen, id] });
  };
  const select = (id: number) => {
    if (finding) {
      if (!suitable.has(id)) return setToast("That villa isn't sharing for all of your chosen time.");
      return toggle(id);
    }
    setRouteVilla(null);
    setPanel({ kind: "villa", id });
  };
  const done = async (message: string) => {
    await refresh();
    setPanel(null);
    setFind((f) => ({ ...f, step: "ask", chosen: [] }));
    setToast(message);
  };
  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const n = Number(new FormData(e.currentTarget).get("villa"));
    const v = data.villas.find((x) => x.number === n);
    if (!v) return setProblem("There's no villa with that number.");
    setProblem("");
    if (phase !== "all") setPhase(v.phase);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (finding || openId === v.id) map.current?.showVilla(v.id);
    else setPanel({ kind: "villa", id: v.id });
  };
  const choosePhase = (p: PhaseChoice) => { setPhase(p); setRouteVilla(null); map.current?.showPhase(p); };
  const villa = panel?.kind === "villa" ? data.villas.find((v) => v.id === panel.id) : undefined;
  const title = panel?.kind === "find" ? (find.step === "ask" ? "I need parking" : "Choose your spaces") : villa ? (villa.id === data.myVillaId ? `Villa ${villa.number}, your villa` : `Villa ${villa.number}`) : "";

  let body: ReactNode = null;
  if (panel?.kind === "find") body = <FindPanel find={find} matches={matches} now={now} onToggle={(id) => { if (!find.chosen.includes(id)) map.current?.showVilla(id); toggle(id); }} onDone={done} onChange={setFind} />;
  else if (villa) body = <VillaPanel key={`${villa.id}-${panel?.kind === "villa" && panel.offer}`} data={data} villa={villa} t={t} now={now} walk={router ? (walks.get(villa.id) ?? null) : null} startOffer={panel?.kind === "villa" && !!panel.offer} onDone={done} onRoute={(id) => { setPanel(null); setRouteVilla(id); }} />;

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col md:flex-row">
      <h1 className="sr-only">Community parking map</h1>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">
          <div className={view === "map" ? "h-full" : "invisible absolute inset-0"} aria-hidden={view !== "map"}>
            <CommunityMap ref={map} villas={data.villas} views={views} myVillaId={data.myVillaId} start="home" route={route} onSelect={select} />
          </div>
          {view === "list" && <div className="absolute inset-0 bg-sand"><ListView data={data} t={t} now={now} phase={phase} walks={walks} onSelect={(id) => { setView("map"); select(id); }} /></div>}

          <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
            <div className="pointer-events-auto flex overflow-hidden rounded-xl border border-line bg-paper shadow-sm" role="group" aria-label="Phase">
              {PHASES.map(([key, label]) => <button key={key} type="button" aria-pressed={phase === key} className="min-h-11 px-3 text-sm font-semibold aria-pressed:bg-green aria-pressed:text-white" onClick={() => choosePhase(key)}>{label}</button>)}
            </div>
            <div className="pointer-events-auto flex gap-2">
              <form onSubmit={search} role="search" className="flex overflow-hidden rounded-xl border border-line bg-paper shadow-sm focus-within:outline-3 focus-within:outline-[#2563b8]">
                <input name="villa" inputMode="numeric" pattern="[0-9]*" aria-label="Find a villa number" placeholder="Villa" className="w-14 bg-transparent pl-3 text-base outline-none placeholder:text-muted md:w-24" onChange={() => problem && setProblem("")} />
                <button className="grid size-11 place-items-center" aria-label="Search"><IconSearch /></button>
              </form>
              <button type="button" className="grid size-11 place-items-center rounded-xl border border-line bg-paper shadow-sm" aria-label={view === "map" ? "Show as a list" : "Show the map"} onClick={() => { void refresh(); setView(view === "map" ? "list" : "map"); }}>{view === "map" ? <IconList /> : <IconMap />}</button>
            </div>
            {problem && <p role="alert" className="pointer-events-auto ml-auto rounded-xl bg-paper px-3 py-2 text-sm font-semibold text-danger shadow-sm">{problem}</p>}
          </div>

          {view === "map" && (
            <div className="absolute bottom-2 left-2">
              {legend && <Legend />}
              <button type="button" aria-expanded={legend} className="mt-2 min-h-11 rounded-xl border border-line bg-paper px-3 text-sm font-semibold shadow-sm" onClick={() => setLegend(!legend)}>{legend ? "Hide key" : "Key"}</button>
              {routeVilla !== null && <button type="button" className="ml-2 min-h-11 rounded-xl border border-line bg-paper px-3 text-sm font-semibold shadow-sm" onClick={() => setRouteVilla(null)}>Hide walk</button>}
            </div>
          )}
          <div aria-live="polite" className="pointer-events-none absolute inset-x-3 top-16 z-10 flex flex-col items-center gap-2">
            {toast && <p className="pointer-events-auto rounded-xl bg-ink px-4 py-3 text-center text-sm font-semibold text-white shadow-lg" data-testid="toast">{toast}</p>}
            {offline && <p className="rounded-xl bg-clay px-4 py-2 text-sm font-semibold text-white">Can&apos;t refresh the map right now. Showing the last known spaces.</p>}
          </div>
        </div>
        <div className="border-t border-line bg-paper md:flex md:items-center md:pr-1">
        {finding ? <p className="min-w-0 flex-1 px-3 py-3 font-semibold">Showing {spacesLabel(find.spaces)} for {formatWindow(time, toWindow(find.window, now).endAt, now)}</p> : <TimeBar picked={picked} preset={preset} now={now} onPick={(at, p) => { setPicked(at); setPreset(p); }} />}
        {data.myVillaId !== null && (
          <div className="grid grid-cols-2 gap-2 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:flex md:py-2">
            <button type="button" data-tour="offer" className="btn-quiet border-green text-green" onClick={() => { const id = data.myVillaId!; setView("map"); setRouteVilla(null); setPanel({ kind: "villa", id, offer: true }); }}>I have a space</button>
            <button type="button" data-tour="need" className="btn-main" onClick={() => { void refresh(); setView("map"); setRouteVilla(null); setFind((f) => ({ ...f, step: "ask", chosen: [] })); setPanel({ kind: "find" }); }}>I need parking</button>
          </div>
        )}
        </div>
      </div>
      {panel && (
        <section key={panel.kind} id="panel" role="dialog" aria-labelledby="panel-title" onKeyDown={(e) => { if (e.key === "Escape") close(); }} className={`sheet absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-3xl border-t border-line bg-paper shadow-[0_-6px_24px_#0002] md:static md:h-auto md:max-h-none md:w-[23rem] md:rounded-none md:border-t-0 md:border-l md:shadow-none ${finding ? "max-h-[52dvh]" : "max-h-[66dvh]"}`}>
          <div className="flex items-center justify-between py-1.5 pr-2 pl-4">
            <h2 id="panel-title" ref={heading} tabIndex={-1} className="text-lg font-bold outline-none">{title}</h2>
            <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-sand" aria-label="Close" onClick={close}><IconClose /></button>
          </div>
          <div ref={scroller} className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6">{body}</div>
        </section>
      )}
    </main>
  );
}

const KEY = [["available", "Available"], ["pending", "My request, waiting"], ["booked", "My booking"], ["none", "Nothing offered"]] as const;
const Legend = () => (
  <ul className="space-y-1.5 rounded-xl border border-line bg-paper p-3 text-sm shadow-sm" aria-label="Map key">
    {KEY.map(([state, label]) => <li key={state} className="flex items-center gap-2"><svg width="18" height="24" viewBox="-6 -8 12 16" aria-hidden="true"><BayShape state={state} /></svg>{label}</li>)}
    <li className="flex items-center gap-2"><span className="tag bg-clay px-1.5 text-white">3</span>Needs parking</li>
  </ul>
);
