"use client";

import { HAZARD_META, type Hazard } from "./types";

interface DecayCurveProps {
  hazards: Hazard[];
  offsetSec: number;
  nightMode?: boolean;
}

const W = 280;
const H = 74;
const PAD_L = 24;
const PAD_R = 8;
const PAD_T = 8;
const PAD_B = 18;
const MAX_MIN = 240;

const xOf = (min: number) => PAD_L + (Math.min(MAX_MIN, Math.max(0, min)) / MAX_MIN) * (W - PAD_L - PAD_R);
const yOf = (conf: number) => PAD_T + (1 - Math.min(1, Math.max(0, conf))) * (H - PAD_T - PAD_B);

export function DecayCurve({ hazards, offsetSec, nightMode = false }: DecayCurveProps) {
  const points: string[] = [];
  for (let m = 0; m <= MAX_MIN; m += 6) {
    const c = Math.pow(2, -m / 90);
    points.push(`${xOf(m).toFixed(1)},${yOf(c).toFixed(1)}`);
  }

  const areaPoints = `${xOf(0)},${yOf(0)} ${points.join(" ")} ${xOf(MAX_MIN)},${yOf(0)}`;
  const active = hazards.filter((h) => !h.cleared && h.confidence > 0.05);
  const offsetMin = Math.round(offsetSec / 60);
  const lineColor = nightMode ? "#22B8CF" : "#0B6E7F";

  return (
    <div
      className={`rounded-xl border p-2.5 transition-colors ${
        nightMode ? "bg-slate-900/60 border-slate-700/70" : "bg-slate-50/90 border-slate-200/80"
      }`}
    >
      <div className={`flex items-center justify-between text-[9.5px] font-mono mb-1 ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
        <span>DECAY · T½ 90m</span>
        <span>TTL 4h</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line
              x1={PAD_L}
              y1={yOf(v)}
              x2={W - PAD_R}
              y2={yOf(v)}
              stroke={nightMode ? "#334155" : "#E2E8F0"}
              strokeWidth="1"
              strokeDasharray={v === 0.5 ? "3 3" : undefined}
            />
            <text x={PAD_L - 4} y={yOf(v) + 3} textAnchor="end" fill={nightMode ? "#64748B" : "#94A3B8"} className="text-[8px] font-mono">
              {Math.round(v * 100)}
            </text>
          </g>
        ))}

        {[0, 90, 180, 240].map((m) => (
          <text key={m} x={xOf(m)} y={H - 4} textAnchor="middle" fill={nightMode ? "#64748B" : "#94A3B8"} className="text-[8px] font-mono">
            {m === 0 ? "0m" : m === 240 ? "4h" : `${m}m`}
          </text>
        ))}

        <polygon points={areaPoints} fill={lineColor} opacity={nightMode ? "0.14" : "0.1"} />
        <polyline points={points.join(" ")} fill="none" stroke={lineColor} strokeWidth="1.8" strokeLinejoin="round" />

        {offsetMin > 0 && (
          <line x1={xOf(offsetMin)} y1={PAD_T} x2={xOf(offsetMin)} y2={yOf(0)} stroke="#F87171" strokeWidth="1.3" strokeDasharray="2 2" />
        )}

        {active.map((h) => {
          const ageMin = (h.ageSeconds ?? 0) / 60;
          return (
            <circle
              key={h.id}
              cx={xOf(ageMin)}
              cy={yOf(h.confidence)}
              r="3.8"
              fill={HAZARD_META[h.type].color}
              stroke="#FFFFFF"
              strokeWidth="1.3"
            >
              <title>{`${h.label}: ${Math.round(h.confidence * 100)}%`}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}
