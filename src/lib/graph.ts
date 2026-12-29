import { PATHS, ROADS } from "@/data/streets";
import { doorOf, type Placed, type XY } from "./geometry";

/** Walking graph of streets and footpaths. Distances are map units; 1 unit is roughly half a metre. */
const METRES_PER_UNIT = 0.5;
const METRES_PER_MINUTE = 75;
const SNAP = 9;

type Kind = "road" | "path";
interface Edge { a: number; b: number; length: number; kind: Kind }

const nodes: XY[] = [];
const edges: Edge[] = [];
const adjacency: { to: number; length: number; kind: Kind }[][] = [];

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function project(p: readonly number[], a: readonly number[], b: readonly number[]) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  const point: XY = [a[0] + dx * t, a[1] + dy * t];
  return { point, distance: dist(p, point) };
}

function nodeAt(p: readonly number[]): number {
  const found = nodes.findIndex((n) => dist(n, p) < 1);
  if (found >= 0) return found;
  nodes.push([p[0], p[1]]);
  return nodes.length - 1;
}

(function build() {
  const lines = [
    ...ROADS.map((r) => ({ kind: "road" as Kind, points: r.points.map((p): XY => [p[0], p[1]]) })),
    ...PATHS.map((points) => ({ kind: "path" as Kind, points: points.map((p): XY => [p[0], p[1]]) })),
  ];
  // Join each line's loose ends to the nearest other line.
  lines.forEach((line, i) => {
    for (const index of [0, line.points.length - 1]) {
      const end = line.points[index];
      let best: { distance: number; point: XY; line: number; segment: number } | undefined;
      lines.forEach((other, j) => {
        if (i === j) return;
        for (let s = 0; s + 1 < other.points.length; s++) {
          const hit = project(end, other.points[s], other.points[s + 1]);
          if (hit.distance <= SNAP && (!best || hit.distance < best.distance)) best = { ...hit, line: j, segment: s };
        }
      });
      if (!best) continue;
      line.points[index] = best.point;
      const target = lines[best.line].points;
      if (dist(target[best.segment], best.point) > 0.5 && dist(target[best.segment + 1], best.point) > 0.5) target.splice(best.segment + 1, 0, best.point);
    }
  });
  for (const { kind, points } of lines) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = nodeAt(points[i]);
      const b = nodeAt(points[i + 1]);
      if (a !== b) edges.push({ a, b, length: dist(nodes[a], nodes[b]), kind });
    }
  }
  nodes.forEach(() => adjacency.push([]));
  for (const { a, b, length, kind } of edges) {
    adjacency[a].push({ to: b, length, kind });
    adjacency[b].push({ to: a, length, kind });
  }
})();

interface Anchor { door: XY; point: XY; edge: Edge; offset: number }
/** Villas join the network at the closest point of the closest street. */
function anchor(door: XY): Anchor {
  let best: Anchor | undefined;
  let bestDistance = Infinity;
  for (const edge of edges) {
    if (edge.kind !== "road") continue;
    const hit = project(door, nodes[edge.a], nodes[edge.b]);
    if (hit.distance < bestDistance) {
      bestDistance = hit.distance;
      best = { door, point: hit.point, edge, offset: hit.distance };
    }
  }
  return best!;
}

export interface Router {
  distanceTo(v: Placed): number;
  pathTo(v: Placed): XY[];
}

/** One Dijkstra run from a starting point; ask it about as many villas as you like. */
export function routerFrom(door: XY, roadsOnly = false): Router {
  const from = anchor(door);
  const cost = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const done = nodes.map(() => false);
  cost[from.edge.a] = dist(from.point, nodes[from.edge.a]);
  cost[from.edge.b] = dist(from.point, nodes[from.edge.b]);
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i;
    if (u < 0) break;
    done[u] = true;
    for (const { to, length, kind } of adjacency[u]) {
      if (roadsOnly && kind !== "road") continue;
      if (cost[u] + length < cost[to]) {
        cost[to] = cost[u] + length;
        previous[to] = u;
      }
    }
  }
  const finish = (to: Anchor) => {
    const viaA = cost[to.edge.a] + dist(to.point, nodes[to.edge.a]);
    const viaB = cost[to.edge.b] + dist(to.point, nodes[to.edge.b]);
    const direct = to.edge === from.edge ? dist(from.point, to.point) : Infinity;
    const length = Math.min(viaA, viaB, direct);
    return { length, node: direct <= length ? -1 : viaA <= viaB ? to.edge.a : to.edge.b };
  };
  return {
    distanceTo(v) {
      const to = anchor(doorOf(v));
      return from.offset + finish(to).length + to.offset;
    },
    pathTo(v) {
      const to = anchor(doorOf(v));
      const middle: XY[] = [];
      for (let n = finish(to).node; n >= 0; n = previous[n]) middle.unshift(nodes[n]);
      return [from.door, from.point, ...middle, to.point, to.door];
    },
  };
}
export const routerFromVilla = (v: Placed) => routerFrom(doorOf(v));

export const walkMinutes = (units: number) => Math.max(1, Math.round((units * METRES_PER_UNIT) / METRES_PER_MINUTE));

export type GateId = "caya" | "caya2";
export const GATES: Record<GateId, { name: string; point: XY }> = {
  caya: { name: "Caya gate (north)", point: [821.9, 297] },
  caya2: { name: "Caya II gate (south)", point: [594.4, 965] },
};
let gateRouters: Record<GateId, Router> | undefined;
export function nearestGate(v: Placed): GateId {
  gateRouters ??= { caya: routerFrom(GATES.caya.point, true), caya2: routerFrom(GATES.caya2.point, true) };
  return gateRouters.caya.distanceTo(v) <= gateRouters.caya2.distanceTo(v) ? "caya" : "caya2";
}
