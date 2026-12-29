import { doorOf, plotCorners, type Placed, type XY } from "@/lib/geometry";
import { Scenery } from "./Scenery";
import { VillaBody, VillaOutline } from "./VillaShape";
import { ZoomFrame } from "./ZoomFrame";

type Numbered = Placed & { number: number };
interface Stop { at: XY; label: string; villa?: Numbered; color: string }

const VillaNumber = ({ v }: { v: Numbered }) => (
  <text transform={`translate(${v.x} ${v.y}) rotate(${v.rotation}) translate(0 -4.5) rotate(${-v.rotation})`} textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="650" fill="#33402f">{v.number}</text>
);

/** The scenery, villas and their numbers, drawn once per page and reused by each map. */
export const GuestMapBase = ({ villas }: { villas: Numbered[] }) => (
  <svg width="0" height="0" className="absolute" aria-hidden="true">
    <defs>
      <g id="community">
        <Scenery labels={false} />
        {villas.map((v, i) => <g key={i} transform={`translate(${v.x} ${v.y}) rotate(${v.rotation})`}><VillaBody frontage={v.frontage} rear={v.rear} depth={v.depth} /></g>)}
      </g>
      <g id="community-numbers">{villas.map((v) => <VillaNumber key={v.number} v={v} />)}</g>
    </defs>
  </svg>
);

/** One route, framed to fit. It can be zoomed and moved, but nothing on it can be tapped or changed. */
export function GuestMap({ title, route, from, to, focus }: { title: string; route: XY[]; from: Stop; to: Stop; focus: XY }) {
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
    const side = above ? -1 : 1;
    return (
      // Anchored to the edge of the villa, so it stays beside it at every zoom.
      <g transform={`translate(${s.at[0]} ${s.at[1] + side * reach})`}><g className="keep-size"><g transform={`translate(${x - s.at[0]} ${side * 18 * px})`}>
        <rect x={-w / 2} y={-13 * px} width={w} height={26 * px} rx={8 * px} fill={s.color} stroke="#fff" strokeWidth={1.5 * px} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={13 * px} fontWeight="700" fill="#fff">{s.label}</text>
      </g></g></g>
    );
  };
  const fromAbove = from.at[1] <= to.at[1];
  return (
    <ZoomFrame size={size} focus={{ x: (focus[0] - cx) / size + 0.5, y: (focus[1] - cy) / size + 0.5 }}>
    <svg role="img" aria-label={title} viewBox={`${cx - size / 2} ${cy - size / 2} ${size} ${size}`} className="community-map block aspect-square w-full">
      <use href="#community" />
      <use href="#community-numbers" className="villa-numbers" />
      {[from, to].map((s, i) => s.villa && (
        <g key={i}>
          <g transform={`translate(${s.villa.x} ${s.villa.y}) rotate(${s.villa.rotation})`}><VillaBody frontage={s.villa.frontage} rear={s.villa.rear} depth={s.villa.depth} tint="#dcebd9" /></g>
          <VillaOutline v={s.villa} kind="mine" />
          <g className="villa-numbers"><VillaNumber v={s.villa} /></g>
        </g>
      ))}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} stroke="#fff" style={{ strokeWidth: `calc(${8 * px}px * var(--z))` }} />
        <path d={d} stroke="#2563b8" style={{ strokeWidth: `calc(${4 * px}px * var(--z))`, strokeDasharray: `calc(${0.1 * px}px * var(--z)) calc(${7 * px}px * var(--z))` }} />
      </g>
      {[from, to].map((s, i) => { const [x, y] = s.villa ? doorOf(s.villa) : s.at; return <g key={i} transform={`translate(${x} ${y})`}><circle className="keep-size" r={6 * px} fill={s.color} stroke="#fff" strokeWidth={2 * px} /></g>; })}
      {label(from, fromAbove)}
      {label(to, !fromAbove)}
    </svg>
    </ZoomFrame>
  );
}
