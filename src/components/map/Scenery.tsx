import { memo } from "react";
import { CLUBHOUSES, COURTS, GATE_MARKS, LAWNS, NEIGHBOURS, PARKS, PLAY, RINGS, ROUNDABOUT, STAGE } from "@/data/landmarks";
import { BOULEVARDS, PATHS, ROADS, type Pt } from "@/data/streets";
import { TREES } from "@/data/trees";

const line = (p: readonly Pt[]) => `M${p.map((q) => q.join(" ")).join("L")}`;
/** Catmull-Rom smoothing, so streets curve the way they do on the ground. */
function curve(p: readonly Pt[]): string {
  if (p.length < 3) return line(p);
  let d = `M${p[0].join(" ")}`;
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, e] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    const f = (n: number) => n.toFixed(1);
    d += `C${f(b[0] + (c[0] - a[0]) / 7)} ${f(b[1] + (c[1] - a[1]) / 7)} ${f(c[0] - (e[0] - b[0]) / 7)} ${f(c[1] - (e[1] - b[1]) / 7)} ${f(c[0])} ${f(c[1])}`;
  }
  return d;
}
const ROAD_D = ROADS.map((r) => curve(r.points)).join("");
const PATH_D = PATHS.map(curve).join("");
const BLVD_D = BOULEVARDS.map(curve).join("");
const polygon = (p: readonly Pt[]) => `${line(p)}Z`;
const [rx, ry] = ROUNDABOUT.at;

/** Everything that isn't a villa. Contains no villa numbers or live data, so it is safe on public pages. */
export const Scenery = memo(function Scenery({ labels = true }: { labels?: boolean }) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      <rect x="-2000" y="-2000" width="5230" height="5180" fill="#dfe6cf" />
      {NEIGHBOURS.map((n, i) => (
        <rect key={i} x={-n.w / 2} y={-n.h / 2} width={n.w} height={n.h} rx="2" fill="#ebe8dc" stroke="#d9d6c8" transform={`translate(${n.at.join(" ")}) rotate(${n.rotation})`} />
      ))}
      {/* Boulevards */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={BLVD_D} stroke="#d5d3c6" strokeWidth="37" />
        <path d={BLVD_D} stroke="#f0eee7" strokeWidth="34" />
        <path d={BLVD_D} stroke="#cfdab8" strokeWidth="5" />
        <circle cx={rx} cy={ry} r={ROUNDABOUT.r + 6} stroke="#d5d3c6" strokeWidth="27" />
        <circle cx={rx} cy={ry} r={ROUNDABOUT.r + 6} stroke="#f0eee7" strokeWidth="24" />
      </g>
      <circle cx={rx} cy={ry} r={ROUNDABOUT.r - 7} fill="#cfdab8" />
      {PARKS.map((p) => (
        <path key={p.name} d={polygon(p.points)} fill="#cddcb5" stroke="#cddcb5" strokeWidth="8" strokeLinejoin="round" />
      ))}
      {/* Paved verges, then the streets themselves */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={ROAD_D} stroke="#ece5d6" strokeWidth="36" />
        <path d={ROAD_D} stroke="#d8d2c4" strokeWidth="17.5" />
        <path d={ROAD_D} stroke="#f8f6f0" strokeWidth="15.5" />
        <path d={ROAD_D} stroke="#dcd7ca" strokeWidth="0.8" strokeDasharray="6 6" />
        <path d={PATH_D} stroke="#ead9b8" strokeWidth="4" />
      </g>
      {LAWNS.map((l, i) => (
        <ellipse key={i} cx={l.at[0]} cy={l.at[1]} rx={l.rx} ry={l.ry} fill="#bfd6a0" />
      ))}
      {RINGS.map((r, i) => (
        <circle key={i} cx={r.at[0]} cy={r.at[1]} r={r.r} fill="none" stroke="#ead9b8" strokeWidth={r.width} />
      ))}
      {PLAY.map((p, i) => (
        <circle key={i} cx={p.at[0]} cy={p.at[1]} r={p.r} fill="#efe1c2" stroke="#e0cfa9" />
      ))}
      {COURTS.map((c, i) => (
        <g key={i} transform={`translate(${c.at.join(" ")}) rotate(${c.rotation})`}>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill={c.kind === "tennis" ? "#8fb98a" : "#e3b98d"} stroke="#fff" />
          <path d={`M${-c.w / 2} 0H${c.w / 2}`} stroke="#fff" />
        </g>
      ))}
      <rect x={STAGE.at[0] - STAGE.w / 2} y={STAGE.at[1] - STAGE.h / 2} width={STAGE.w} height={STAGE.h} fill="#d8cfbe" stroke="#fff" />
      <path d={`M${STAGE.at[0] - 18} ${STAGE.at[1] - 18}q-9 18 0 36M${STAGE.at[0] - 24} ${STAGE.at[1] - 16}q-8 16 0 32`} fill="none" stroke="#fff" strokeWidth="1.5" />
      {CLUBHOUSES.map((c, i) => (
        <g key={i}>
          {c.buildings.map((points, j) => (
            <path key={j} d={polygon(points)} fill="#fbf7ee" stroke="#d3cab7" />
          ))}
          {c.pools.map((p, j) => (
            <rect key={j} x={p.at[0] - p.w / 2} y={p.at[1] - p.h / 2} width={p.w} height={p.h} rx="2" fill="#a9d5dd" stroke="#fff" />
          ))}
        </g>
      ))}
      {GATE_MARKS.map((g) => (
        <rect key={g.name} x={g.at[0] - g.size[0] / 2} y={g.at[1] - g.size[1] / 2} width={g.size[0]} height={g.size[1]} rx="2" fill="#c9b48f" stroke="#fff" />
      ))}
      <g transform="translate(1.6 2.2)" fill="#5f7a4b" opacity="0.2">
        {TREES.map((d, i) => <path key={i} d={d} />)}
      </g>
      {TREES.map((d, i) => <path key={i} d={d} fill={["#b3cb95", "#a7c28a", "#bcd2a0"][i]} />)}
      {labels && (
        <g className="map-places" fill="#4c6142" fontSize="11" fontWeight="600" textAnchor="middle">
          <text x="846" y="648">Central Park</text>
          <text x="238" y="470">Pocket park</text>
          <text x="275" y="760">Tennis</text>
          <text x="942" y="868">Pocket park</text>
          <text x="760" y="484">Clubhouse</text>
          <text x="578" y="829">Clubhouse</text>
          <text x="822" y="293">Caya gate</text>
          <text x="594" y="985">Caya II gate</text>
        </g>
      )}
    </g>
  );
});
