export interface Placed {
  x: number;
  y: number;
  rotation: number;
  frontage: number;
  rear: number;
  depth: number;
}
export type XY = [number, number];

/** Local plot coordinates (+y towards the street) → map units. */
export function toMap(v: Pick<Placed, "x" | "y" | "rotation">, x: number, y: number): XY {
  const a = (v.rotation * Math.PI) / 180;
  return [v.x + x * Math.cos(a) - y * Math.sin(a), v.y + x * Math.sin(a) + y * Math.cos(a)];
}
export function plotCorners(v: Placed): XY[] {
  const h = v.depth / 2;
  return [toMap(v, -v.frontage / 2, h), toMap(v, v.frontage / 2, h), toMap(v, v.rear / 2, -h), toMap(v, -v.rear / 2, -h)];
}
/** Where the driveway meets the street. */
export const doorOf = (v: Placed): XY => toMap(v, 0, v.depth / 2);

/** Separating-axis test for two convex polygons. Touching edges do not count. */
export function polygonsOverlap(a: XY[], b: XY[], tolerance = 0.01): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const project = (p: XY) => (p[0] * (y2 - y1) - p[1] * (x2 - x1)) / len;
      const pa = a.map(project);
      const pb = b.map(project);
      if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= tolerance) return false;
    }
  }
  return true;
}
