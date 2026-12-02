"use client";

import { useState } from "react";
import { rs } from "@/lib/money";

const W = 320;
const H = 120;
const BASE = 100;
// On the dark card: money in is the solid green line, money out the dashed amber one.
// The dash, the legend and the reading above the chart mean colour is never the only clue.
const IN = "#7ee29a";
const OUT = "#ffb27a";

/** A gentle curve through the points (Catmull-Rom, written as Bezier segments). */
function curve(points: (readonly [number, number])[]): string {
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, e] = [points[Math.max(i - 1, 0)], points[i], points[i + 1], points[Math.min(i + 2, points.length - 1)]];
    d += ` C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c[0]},${c[1]}`;
  }
  return d;
}

/** Money in and money out per month, as two lines on one scale. Touch or point at a month to read it. */
export function MoneyChart({
  labels,
  fullLabels,
  moneyIn,
  moneyOut,
  currency,
}: {
  labels: string[];
  fullLabels: string[];
  moneyIn: number[];
  moneyOut: number[];
  currency: string;
}) {
  const [active, setActive] = useState(labels.length - 1);
  const top = Math.max(...moneyIn, ...moneyOut, 1);
  const x = (i: number) => (labels.length === 1 ? W / 2 : 14 + (i * (W - 28)) / (labels.length - 1));
  // Curves are kept inside the chart: a smooth line can otherwise dip a little below zero
  const y = (v: number) => BASE - (v / top) * 84;
  const inPoints = moneyIn.map((v, i) => [x(i), y(v)] as const);
  const outPoints = moneyOut.map((v, i) => [x(i), y(v)] as const);
  const inLine = curve(inPoints);
  const every = labels.length > 8 ? 2 : 1;

  function pick(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * W;
    let nearest = 0;
    inPoints.forEach((p, i) => {
      if (Math.abs(p[0] - at) < Math.abs(inPoints[nearest][0] - at)) nearest = i;
    });
    setActive(nearest);
  }

  return (
    <div className="mt-3">
      {/* The reading sits in its own row above the chart, so it never covers a line */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
        <span className="text-[#a4a4a5]">{fullLabels[active]}</span>
        <span className="tabular-nums">
          <span className="font-semibold">{rs(moneyIn[active], currency)}</span> <span className="text-[#a4a4a5]">in</span>
          <span className="mx-1.5 text-[#636366]">·</span>
          <span className="font-semibold">{rs(moneyOut[active], currency)}</span> <span className="text-[#a4a4a5]">out</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block w-full touch-none" role="img" aria-label="Money in and money out for each month" onPointerMove={pick} onPointerDown={pick}>
        <clipPath id="plot"><rect x="0" y="0" width={W} height={BASE + 1} /></clipPath>
        <g clipPath="url(#plot)">
          <path d={`${inLine} L${inPoints[inPoints.length - 1][0]},${BASE} L${inPoints[0][0]},${BASE} Z`} fill={IN} fillOpacity="0.14" />
          <path d={inLine} fill="none" stroke={IN} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d={curve(outPoints)} fill="none" stroke={OUT} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 6" />
        </g>
        <line x1={inPoints[active][0]} x2={inPoints[active][0]} y1="0" y2={BASE} stroke="#ffffff" strokeOpacity="0.3" strokeWidth="1" />
        <circle cx={inPoints[active][0]} cy={inPoints[active][1]} r="5" fill={IN} stroke="#1c1c1e" strokeWidth="2.5" />
        <circle cx={outPoints[active][0]} cy={outPoints[active][1]} r="5" fill={OUT} stroke="#1c1c1e" strokeWidth="2.5" />
        {labels.map((label, i) =>
          (labels.length - 1 - i) % every === 0 ? (
            <text key={i} x={x(i)} y={H - 4} textAnchor="middle" fontSize="10" fill="#a4a4a5">
              {label}
            </text>
          ) : null,
        )}
      </svg>
      <div className="mt-1 flex gap-5 text-xs text-[#a4a4a5]">
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: IN }} />Money in</span>
        <span className="flex items-center gap-2">
          <svg width="16" height="4" aria-hidden><line x1="1" x2="15" y1="2" y2="2" stroke={OUT} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 6" /></svg>Money out
        </span>
      </div>
    </div>
  );
}
