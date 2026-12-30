import { memo } from "react";
import type { Bay } from "@/lib/status";
import type { Placed } from "@/lib/geometry";

export const BAY_W = 10;
export const BAY_H = 14;
const FILL: Record<Bay, string> = { available: "#23874f", pending: "#f2b43c", booked: "#2563b8", hosting: "#7b3fa3", none: "#ece6d8" };

/** Each state has its own mark as well as a colour. */
export function BayMark({ state }: { state: Bay }) {
  if (state === "available") return <path d="M-1.8 4V-4H.6a2.4 2.4 0 0 1 0 4.8H-1.8" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
  if (state === "pending") return <path d="M0-3.6A3.6 3.6 0 1 1-.01-3.6M0-1.8V.2L1.5 1.2" fill="none" stroke="#3d2c00" strokeWidth="1.3" strokeLinecap="round" />;
  if (state === "booked") return <path d="M-3 .2L-.8 2.6 3-2.4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />;
  if (state === "hosting") return <path fillRule="evenodd" d="M-3.9 3.2V.2L-2.7-3h5.4L3.9.2v3H2.5V2.1h-5v1.1ZM-2.4-.3h4.8L1.8-1.9h-3.6Z" fill="#fff" />;
  return null;
}

export function BayShape({ state, rotation = 0 }: { state: Bay; rotation?: number }) {
  return (
    <g className="bay">
      <rect x={-BAY_W / 2} y={-BAY_H / 2} width={BAY_W} height={BAY_H} rx="1.6" fill={FILL[state]} stroke={state === "none" ? "#b9ae97" : "#fff"} strokeWidth="0.8" strokeDasharray={state === "none" ? "1.8 1.4" : undefined} />
      <g transform={`rotate(${-rotation})`}><BayMark state={state} /></g>
    </g>
  );
}

/** Plot and roof only, used on its own for the decorative map. */
export function VillaBody({ frontage, rear, depth, tint = "#f3e9d3" }: Pick<Placed, "frontage" | "rear" | "depth"> & { tint?: string }) {
  const h = depth / 2;
  const roof = Math.min(frontage, (frontage + rear) / 2, rear + 14) - 8;
  const top = -h + 7;
  const height = depth - 7 - BAY_H - 5;
  return (
    <>
      <path className="plot" d={`M${-frontage / 2} ${h}H${frontage / 2}L${rear / 2} ${-h}H${-rear / 2}Z`} fill={tint} stroke="#d9c9a5" strokeWidth="0.8" strokeLinejoin="round" />
      <rect x={-roof / 2 + 1.5} y={top + 2} width={roof} height={height} rx="1.5" fill="#6b5a3a" opacity="0.2" />
      <rect x={-roof / 2} y={top} width={roof} height={height} rx="1.5" fill="#fffdf8" stroke="#dccfb4" strokeWidth="0.7" />
      <path d={`M${-roof / 2} ${top + 6}H${roof / 2}`} stroke="#e9dfca" strokeWidth="0.8" />
    </>
  );
}

/** Outlines are drawn above every plot, so neighbours never cover them. */
export function VillaOutline({ v, kind }: { v: Placed; kind: "mine" | "suitable" | "selected" }) {
  const h = v.depth / 2 + 1.5;
  return <path className={`outline-${kind}`} fill="none" strokeLinejoin="round" transform={`translate(${v.x} ${v.y}) rotate(${v.rotation})`} d={`M${-v.frontage / 2 - 1.5} ${h}H${v.frontage / 2 + 1.5}L${v.rear / 2 + 1.5} ${-h}H${-v.rear / 2 - 1.5}Z`} />;
}

export interface VillaShapeProps extends Placed {
  id: number;
  number: number;
  bay1: Bay;
  bay2: Bay;
  label: string;
  mine: boolean;
  dim: boolean;
  selected: boolean;
  tabbable: boolean;
}

export const VillaShape = memo(function VillaShape(p: VillaShapeProps) {
  const h = p.depth / 2;
  const hit = Math.max(p.frontage, 28);
  const bayY = h - BAY_H / 2 - 1.5;
  const roofMid = (-h + 7 + (h - BAY_H - 5)) / 2 + 1.5;
  const inset = `M${-p.frontage / 2 + 1.5} ${h - 1.5}H${p.frontage / 2 - 1.5}L${p.rear / 2 - 1.5} ${-h + 1.5}H${-p.rear / 2 + 1.5}Z`;
  return (
    <g
      id={`villa-${p.id}`}
      data-villa={p.id}
      data-number={p.number}
      role="button"
      tabIndex={p.tabbable ? 0 : -1}
      aria-label={p.label}
      aria-pressed={p.selected}
      className={`villa${p.dim ? " dim" : ""}`}
      transform={`translate(${p.x} ${p.y}) rotate(${p.rotation})`}
    >
      <VillaBody frontage={p.frontage} rear={p.rear} depth={p.depth} tint={p.mine ? "#dcebd9" : undefined} />
      <g className="detail">
        <g transform={`translate(${-BAY_W / 2 - 0.8} ${bayY})`}><BayShape state={p.bay1} rotation={p.rotation} /></g>
        <g transform={`translate(${BAY_W / 2 + 0.8} ${bayY})`}><BayShape state={p.bay2} rotation={p.rotation} /></g>
        <text className="villa-number" transform={`translate(0 ${roofMid}) rotate(${-p.rotation})`} textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="650" fill="#33402f">{p.number}</text>
      </g>
      <path className="focus-ring" d={inset} fill="none" strokeLinejoin="round" />
      <rect x={-hit / 2} y={-h} width={hit} height={p.depth} fill="transparent" />
    </g>
  );
});
