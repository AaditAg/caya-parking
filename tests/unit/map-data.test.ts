import { describe, expect, it } from "vitest";
import { VILLAS } from "@/data/villas";
import { ROADS } from "@/data/streets";
import { doorOf, plotCorners, polygonsOverlap } from "@/lib/geometry";
import { nearestGate, routerFromVilla } from "@/lib/graph";

const v = (n: number) => VILLAS.find((x) => x.number === n)!;

describe("map data", () => {
  it("has villas 1 to 247 exactly once, split 147 and 100", () => {
    expect(VILLAS.map((x) => x.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 247 }, (_, i) => i + 1));
    expect(VILLAS.filter((x) => x.phase === "caya").every((x) => x.number <= 147)).toBe(true);
    expect(VILLAS.filter((x) => x.phase === "caya")).toHaveLength(147);
    expect(VILLAS.filter((x) => x.phase === "caya2")).toHaveLength(100);
  });
  it("has no overlapping plots, all inside the map", () => {
    const plots = VILLAS.map((x) => ({ n: x.number, c: plotCorners(x) }));
    const bad: string[] = [];
    plots.forEach((a, i) => plots.slice(i + 1).forEach((b) => { if (polygonsOverlap(a.c, b.c)) bad.push(`${a.n}/${b.n}`); }));
    expect(bad).toEqual([]);
    for (const { c } of plots) for (const [x, y] of c) expect(x > 0 && x < 1230 && y > 0 && y < 1180).toBe(true);
  });
  it("keeps street centre lines clear of every plot", () => {
    const bad: string[] = [];
    for (const r of ROADS) for (let i = 0; i + 1 < r.points.length; i++) {
      const [a, b] = [r.points[i], r.points[i + 1]];
      for (const x of VILLAS) if (polygonsOverlap(plotCorners(x), [[a[0], a[1]], [b[0], b[1]], [b[0] + 0.1, b[1] + 0.1]], 0.2)) bad.push(`${r.name}/${x.number}`);
    }
    expect(bad).toEqual([]);
  });
  it("faces every driveway onto a nearby street", () => {
    for (const x of VILLAS) {
      const [dx, dy] = doorOf(x);
      const d = Math.min(...ROADS.flatMap((r) => r.points.slice(1).map((b, i) => {
        const a = r.points[i]; const t = Math.max(0, Math.min(1, ((dx - a[0]) * (b[0] - a[0]) + (dy - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)));
        return Math.hypot(dx - a[0] - t * (b[0] - a[0]), dy - a[1] - t * (b[1] - a[1]));
      })));
      expect(d, `villa ${x.number}`).toBeLessThan(36);
    }
  });
  it("connects every villa on foot and follows streets, not straight lines", () => {
    const router = routerFromVilla(v(60));
    for (const x of VILLAS) expect(Number.isFinite(router.distanceTo(x)), `villa ${x.number}`).toBe(true);
    // 48 and 173 are close as the crow flies but on different streets.
    const straight = Math.hypot(v(48).x - v(173).x, v(48).y - v(173).y);
    expect(routerFromVilla(v(48)).distanceTo(v(173))).toBeGreaterThan(straight * 2);
    const path = router.pathTo(v(148));
    const length = path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
    expect(length).toBeCloseTo(router.distanceTo(v(148)), 3);
  });
  it("suggests the closest gate by road", () => {
    expect(nearestGate(v(1))).toBe("caya");
    expect(nearestGate(v(246))).toBe("caya2");
  });
});
