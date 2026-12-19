"use client";

import { HAZARD_META, type Hazard } from "./types";

interface DecayCurveProps {
  hazards: Hazard[];
  offsetSec: number;
}

const W = 280;
const H = 76;
const PAD_L = 26;
const PAD_R = 10;
const PAD_T = 8;
const PAD_B = 18;
const MAX_MIN = 240; // 4-hour DynamoDB TTL window

const xOf = (min: number) => PAD_L + (Math.min(MAX_MIN, Math.max(0, min)) / MAX_MIN) * (W - PAD_L - PAD_R);
const yOf = (conf: number) => PAD_T + (1 - Math.min(1, Math.max(0, conf))) * (H - PAD_T - PAD_B);

export function DecayCurve({ hazards, offsetSec }: DecayCurveProps) {
  const points: string[] = [];
  for (let m = 0; m <= MAX_MIN; m += 6) {
    const c = Math.pow(2, -m / 90);
    points.push(`${xOf(m).toFixed(1)},${yOf(c).toFixed(1)}`);
  }

  const areaPoints = `${xOf(0)},${yOf(0)} ${points.join(" ")} ${xOf(MAX_MIN)},${yOf(0)}`;
  const active = hazards.filter((h) => !h.cleared && h.confidence > 0.05);
  const offsetMin = Math.round(offsetSec / 60);

  return (
    <div className="bg-[#FAF9F6] border border-[#D9D6CC] rounded-md p-2.5">
      <div className="flex items-center justify-between text-[10px] font-mono text-[#52606D] mb-1">
        <span>DECAY CURVE · T½ = 90m</span>
        <span>TTL 4h</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible">
        {/* Horizontal grid guides */}
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={PAD_L} y1={yOf(v)} x2={W - PAD_R} y2={yOf(v)} stroke="#E3E0D6" strokeWidth="1" strokeDasharray={v === 0.5 ? "3 3" : undefined} />
            <text x={PAD_L - 4} y={yOf(v) + 3} textAnchor="end" className="fill-[#7B8794] text-[8px] font-mono">
              {Math.round(v * 100)}
            </text>
          </g>
        ))}

        {/* X axis ticks */}
        {[0, 90, 180, 240].map((m) => (
          <text key={m} x={xOf(m)} y={H - 4} textAnchor="middle" className="fill-[#7B8794] text-[8px] font-mono">
            {m === 0 ? "0m" : m === 240 ? "4h" : `${m}m`}
          </text>
        ))}

        {/* Decay curve fill & stroke */}
        <polygon points={areaPoints} fill="#0F5E6B" opacity="0.08" />
        <polyline points={points.join(" ")} fill="none" stroke="#0F5E6B" strokeWidth="1.6" strokeLinejoin="round" />

        {/* Simulated offset marker */}
        {offsetMin > 0 && (
          <line
            x1={xOf(offsetMin)}
            y1={PAD_T}
            x2={xOf(offsetMin)}
            y2={yOf(0)}
            stroke="#C2412D"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
        )}

        {/* Active hazard dots placed at their current age vs confidence */}
        {active.map((h) => {
          const ageMin = (h.ageSeconds ?? 0) / 60;
          return (
            <circle
              key={h.id}
              cx={xOf(ageMin)}
              cy={yOf(h.confidence)}
              r="3.5"
              fill={HAZARD_META[h.type].color}
              stroke="#FFFFFF"
              strokeWidth="1.2"
            >
              <title>
                {h.label}: {Math.round(h.confidence * 100)}% at {Math.round(ageMin)}m old
              </title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}
