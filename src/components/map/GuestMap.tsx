import { doorOf, plotCorners, type Placed, type XY } from "@/lib/geometry";
import { Scenery } from "./Scenery";
import { VillaBody, VillaOutline } from "./VillaShape";

interface Stop { at: XY; label: string; villa?: Placed; color: string }

/** The scenery and unnumbered villas, drawn once per page and reused by each map. */
export const GuestMapBase = ({ villas }: { villas: Placed[] }) => (
  <svg width="0" height="0" className="absolute" aria-hidden="true">
    <defs>
      <g id="community">
        <Scenery labels={false} />
        {villas.map((v, i) => <g key={i} transform={`translate(${v.x} ${v.y}) rotate(${v.rotation})`}><VillaBody frontage={v.frontage} rear={v.rear} depth={v.depth} /></g>)}
      </g>
    </defs>
  </svg>
);

/** A still picture of one route, framed to fit. Nothing on it can be tapped or changed. */
export function GuestMap({ title, route, from, to }: { title: string; route: XY[]; from: Stop; to: Stop }) {
  const points = [...route, ...[from, to].flatMap((s) => (s.villa ? plotCorners(s.villa) : [s.at]))];
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const size = Math.max(240, (Math.max(...xs) - Math.min(...xs)) * 1.15, (Math.max(...ys) - Math.min(...ys)) * 1.3);
  // One screen pixel on a 375px phone, so labels and lines look the same at any zoom.
  const px = size / 340;
  const d = `M${route.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}`;
  const label = (s: Stop, above: boolean) => {
    const w = (s.label.length * 7.4 + 20) * px;
    const reach = s.villa ? Math.max(...plotCorners(s.villa).map((p) => Math.abs(p[1] - s.at[1]))) : 6 * px;
    const x = Math.max(cx - size / 2 + w / 2 + 4 * px, Math.min(cx + size / 2 - w / 2 - 4 * px, s.at[0]));
    const y = s.at[1] + (above ? -1 : 1) * (reach + 18 * px);
    return (
      <g transform={`translate(${x} ${y})`}>
        <rect x={-w / 2} y={-13 * px} width={w} height={26 * px} rx={8 * px} fill={s.color} stroke="#fff" strokeWidth={1.5 * px} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={13 * px} fontWeight="700" fill="#fff">{s.label}</text>
      </g>
    );
  };
  const fromAbove = from.at[1] <= to.at[1];
  return (
    <svg role="img" aria-label={title} viewBox={`${cx - size / 2} ${cy - size / 2} ${size} ${size}`} className="community-map block aspect-square w-full rounded-2xl border border-line">
      <use href="#community" />
      {[from, to].map((s, i) => s.villa && (
        <g key={i}>
          <g transform={`translate(${s.villa.x} ${s.villa.y}) rotate(${s.villa.rotation})`}><VillaBody frontage={s.villa.frontage} rear={s.villa.rear} depth={s.villa.depth} tint="#dcebd9" /></g>
          <VillaOutline v={s.villa} kind="mine" />
        </g>
      ))}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} stroke="#fff" strokeWidth={8 * px} />
        <path d={d} stroke="#2563b8" strokeWidth={4 * px} strokeDasharray={`${0.1 * px} ${7 * px}`} />
      </g>
      {[from, to].map((s, i) => { const [x, y] = s.villa ? doorOf(s.villa) : s.at; return <circle key={i} cx={x} cy={y} r={6 * px} fill={s.color} stroke="#fff" strokeWidth={2 * px} />; })}
      {label(from, fromAbove)}
      {label(to, !fromAbove)}
    </svg>
  );
}
