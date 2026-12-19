"use client";

import { useState } from "react";
import {
  HAZARD_META,
  LANDMARKS,
  STREETS_X,
  STREETS_Y,
  getPlaceName,
  type Hazard,
  type RouteInfo,
} from "./types";

interface NeighborhoodMapProps {
  hazards: Hazard[];
  fastest: RouteInfo | null;
  safest: RouteInfo | null;
  start: [number, number];
  end: [number, number];
  selectedCell: [number, number] | null;
  onSelectCell: (cell: [number, number]) => void;
  showFastest: boolean;
  showSafest: boolean;
  hoveredHazardId?: string | null;
  radiusM?: number | null;
}

const PAD_X = 88;
const PAD_Y = 72;
const CELL = 112;
const MAP_W = PAD_X * 2 + CELL * 4;
const MAP_H = PAD_Y * 2 + CELL * 4;

const toX = (gx: number) => PAD_X + gx * CELL;
const toY = (gy: number) => PAD_Y + gy * CELL;
const METERS_PER_CELL = 180;

function pathToPoints(path: [number, number][] | undefined, dx = 0, dy = 0): string {
  if (!path || path.length === 0) return "";
  return path.map(([gx, gy]) => `${toX(gx) + dx},${toY(gy) + dy}`).join(" ");
}

export function NeighborhoodMap({
  hazards,
  fastest,
  safest,
  start,
  end,
  selectedCell,
  onSelectCell,
  showFastest,
  showSafest,
  hoveredHazardId,
  radiusM = null,
}: NeighborhoodMapProps) {
  const [hoveredCell, setHoveredCell] = useState<[number, number] | null>(null);

  const activeByCell = new Map<string, Hazard[]>();
  for (const h of hazards) {
    if (!h.cleared && h.confidence > 0.05) {
      const key = `${h.x},${h.y}`;
      const list = activeByCell.get(key) || [];
      list.push(h);
      activeByCell.set(key, list);
    }
  }

  const inspectCell = hoveredCell || selectedCell;
  const inspectHazards = inspectCell ? activeByCell.get(`${inspectCell[0]},${inspectCell[1]}`) || [] : [];

  return (
    <div className="relative flex flex-col h-full bg-[#EAE7DF] select-none">
      {/* Subtle cartographic SVG canvas */}
      <div className="relative flex-1 flex items-start justify-center overflow-hidden px-3 pt-2 pb-11 sm:px-4 sm:pt-3 sm:pb-12">
        <svg
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          className="w-full h-full max-h-[calc(100vh-9.5rem)] drop-shadow-[0_1px_0_rgba(20,28,36,0.04)]"
          role="img"
          aria-label="Interactive neighborhood winter walking map"
        >
          <defs>
            <pattern id="parkHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#BDD0BF" strokeWidth="1.2" />
            </pattern>
            <filter id="labelHalo" x="-20%" y="-20%" width="140%" height="140%">
              <feMorphology in="SourceAlpha" operator="dilate" radius="2.5" result="dilated" />
              <feFlood floodColor="#EAE7DF" result="bg" />
              <feComposite in="bg" in2="dilated" operator="in" result="halo" />
              <feMerge>
                <feMergeNode in="halo" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer map frame background */}
          <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="#EAE7DF" rx="8" />

          {/* City blocks (4x4 interior quads between the 5x5 street grid) */}
          {Array.from({ length: 4 }).map((_, by) =>
            Array.from({ length: 4 }).map((__, bx) => {
              const x = toX(bx) + 14;
              const y = toY(by) + 14;
              const s = CELL - 28;
              const isPark = bx === 0 && by === 3; // Winter Park area
              const isPlaza = (bx === 1 || bx === 2) && (by === 1 || by === 2);
              const isMarket = bx === 0 && by === 0;

              return (
                <g key={`blk-${bx}-${by}`}>
                  <rect
                    x={x}
                    y={y}
                    width={s}
                    height={s}
                    rx="4"
                    fill={isPark ? "#D6E3D7" : isMarket ? "#E3DED2" : isPlaza ? "#DFDCD3" : "#E1DDD4"}
                    stroke={isPark ? "#B8CEBA" : "#D4CFC4"}
                    strokeWidth="1"
                  />
                  {isPark && (
                    <>
                      <rect x={x + 6} y={y + 6} width={s - 12} height={s - 12} rx="3" fill="url(#parkHatch)" opacity="0.55" />
                      <circle cx={x + s * 0.3} cy={y + s * 0.35} r="8" fill="#AEC6B1" opacity="0.7" />
                      <circle cx={x + s * 0.68} cy={y + s * 0.62} r="10" fill="#AEC6B1" opacity="0.6" />
                    </>
                  )}
                  {!isPark && (
                    <g fill="#D1CCC0" opacity="0.85">
                      <rect x={x + 8} y={y + 8} width={s * 0.38} height={s * 0.32} rx="2" />
                      <rect x={x + s * 0.54} y={y + 10} width={s * 0.36} height={s * 0.44} rx="2" />
                      <rect x={x + 10} y={y + s * 0.52} width={s * 0.36} height={s * 0.36} rx="2" />
                    </g>
                  )}
                </g>
              );
            })
          )}

          {/* Street corridors — casing + roadbed */}
          {Array.from({ length: 5 }).map((_, i) => (
            <g key={`str-h-${i}`}>
              <line x1={PAD_X - 24} y1={toY(i)} x2={MAP_W - PAD_X + 24} y2={toY(i)} stroke="#D2CDC1" strokeWidth="22" strokeLinecap="round" />
              <line x1={PAD_X - 24} y1={toY(i)} x2={MAP_W - PAD_X + 24} y2={toY(i)} stroke="#F9F8F4" strokeWidth="18" strokeLinecap="round" />
              <line x1={PAD_X - 18} y1={toY(i)} x2={MAP_W - PAD_X + 18} y2={toY(i)} stroke="#DEDAD0" strokeWidth="1" strokeDasharray="6 8" />
            </g>
          ))}
          {Array.from({ length: 5 }).map((_, i) => (
            <g key={`str-v-${i}`}>
              <line x1={toX(i)} y1={PAD_Y - 24} x2={toX(i)} y2={MAP_H - PAD_Y + 24} stroke="#D2CDC1" strokeWidth="22" strokeLinecap="round" />
              <line x1={toX(i)} y1={PAD_Y - 24} x2={toX(i)} y2={MAP_H - PAD_Y + 24} stroke="#F9F8F4" strokeWidth="18" strokeLinecap="round" />
              <line x1={toX(i)} y1={PAD_Y - 18} x2={toX(i)} y2={MAP_H - PAD_Y + 18} stroke="#DEDAD0" strokeWidth="1" strokeDasharray="6 8" />
            </g>
          ))}

          {/* Street axis labels */}
          {STREETS_X.map((name, i) => (
            <text
              key={`lbl-x-${name}`}
              x={toX(i)}
              y={26}
              textAnchor="middle"
              className="fill-[#5E6A75] text-[10px] font-mono font-medium uppercase tracking-wider"
            >
              {name}
            </text>
          ))}
          {STREETS_Y.map((name, i) => (
            <text
              key={`lbl-y-${name}`}
              x={16}
              y={toY(i) + 4}
              textAnchor="start"
              className="fill-[#5E6A75] text-[10px] font-mono font-medium uppercase tracking-wider"
            >
              {name.replace(" St", "")}
            </text>
          ))}

          {/* OpenSearch Geo-Radius Overlay centered at Origin A */}
          {radiusM && (
            <g className="pointer-events-none">
              <circle
                cx={toX(start[0])}
                cy={toY(start[1])}
                r={(radiusM / METERS_PER_CELL) * CELL}
                fill="#0F5E6B"
                fillOpacity="0.06"
                stroke="#0F5E6B"
                strokeWidth="1.5"
                strokeDasharray="6 4"
                strokeOpacity="0.65"
              />
              <text
                x={toX(start[0])}
                y={Math.max(40, toY(start[1]) - (radiusM / METERS_PER_CELL) * CELL - 6)}
                textAnchor="middle"
                className="fill-[#0F5E6B] text-[9.5px] font-mono font-semibold"
              >
                {radiusM}m geo-radius
              </text>
            </g>
          )}

          {/* Fastest Route (Dashed Vermilion, slightly offset so overlap stays clear) */}
          {showFastest && fastest?.path && fastest.path.length > 1 && (
            <g>
              <polyline
                points={pathToPoints(fastest.path, 4, 4)}
                fill="none"
                stroke="#F9F8F4"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.85"
              />
              <polyline
                points={pathToPoints(fastest.path, 4, 4)}
                fill="none"
                stroke="#C2412D"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="8 6"
                className="animate-route-march"
              />
            </g>
          )}

          {/* Recommended Safe Route (Solid Alpine Teal) */}
          {showSafest && safest?.path && safest.path.length > 1 && (
            <g>
              <polyline
                points={pathToPoints(safest.path, -2, -2)}
                fill="none"
                stroke="#F9F8F4"
                strokeWidth="10"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={pathToPoints(safest.path, -2, -2)}
                fill="none"
                stroke="#0F5E6B"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Interactive Intersection Nodes */}
          {Array.from({ length: 5 }).map((_, y) =>
            Array.from({ length: 5 }).map((__, x) => {
              const cx = toX(x);
              const cy = toY(y);
              const isStart = start[0] === x && start[1] === y;
              const isEnd = end[0] === x && end[1] === y;
              const isSelected = selectedCell?.[0] === x && selectedCell?.[1] === y;
              const isHovered = hoveredCell?.[0] === x && hoveredCell?.[1] === y;
              const cellHazards = activeByCell.get(`${x},${y}`) || [];
              const topHazard = cellHazards[0];
              const isHighlightedHazard = cellHazards.some((h) => h.id === hoveredHazardId);
              const landmark = LANDMARKS[`${x},${y}`];

              return (
                <g
                  key={`node-${x}-${y}`}
                  transform={`translate(${cx}, ${cy})`}
                  onClick={() => onSelectCell([x, y])}
                  onMouseEnter={() => setHoveredCell([x, y])}
                  onMouseLeave={() => setHoveredCell(null)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Select ${getPlaceName(x, y)}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectCell([x, y]);
                    }
                  }}
                >
                  {/* Large accessible hit target */}
                  <circle r="30" fill="transparent" />

                  {/* Selection ring */}
                  {(isSelected || isHighlightedHazard) && (
                    <circle
                      r={isHighlightedHazard ? 24 : 21}
                      fill="none"
                      stroke="#141C24"
                      strokeWidth="2"
                      strokeDasharray={isSelected ? "4 3" : undefined}
                    />
                  )}

                  {/* Pulse ring for high-confidence recent hazard */}
                  {topHazard && topHazard.confidence >= 0.55 && (
                    <circle
                      r="16"
                      fill={HAZARD_META[topHazard.type].color}
                      opacity="0.28"
                      className="animate-pulse-ring"
                    />
                  )}

                  {/* Active hazard marker */}
                  {topHazard ? (
                    <g>
                      <circle
                        r="12"
                        fill={HAZARD_META[topHazard.type].color}
                        stroke="#FFFFFF"
                        strokeWidth="2.5"
                      />
                      <text
                        y="3.5"
                        textAnchor="middle"
                        className="fill-white text-[9px] font-mono font-semibold"
                      >
                        {Math.round(topHazard.confidence * 100)}
                      </text>
                      {cellHazards.length > 1 && (
                        <g transform="translate(10, -10)">
                          <circle r="6.5" fill="#141C24" stroke="#FFFFFF" strokeWidth="1.5" />
                          <text y="2.8" textAnchor="middle" className="fill-white text-[7.5px] font-mono font-semibold">
                            +{cellHazards.length - 1}
                          </text>
                        </g>
                      )}
                    </g>
                  ) : isStart ? (
                    <g>
                      <circle r="12" fill="#0F5E6B" stroke="#FFFFFF" strokeWidth="3" />
                      <text y="4" textAnchor="middle" className="fill-white text-[10px] font-mono font-bold">
                        A
                      </text>
                    </g>
                  ) : isEnd ? (
                    <g>
                      <circle r="12" fill="#141C24" stroke="#FFFFFF" strokeWidth="3" />
                      <text y="4" textAnchor="middle" className="fill-white text-[10px] font-mono font-bold">
                        B
                      </text>
                    </g>
                  ) : (
                    <circle
                      r={isHovered ? 7.5 : 5}
                      fill={isHovered ? "#141C24" : "#FAF9F6"}
                      stroke={isHovered ? "#FFFFFF" : "#9AA3AC"}
                      strokeWidth="2"
                      className="transition-all duration-150"
                    />
                  )}

                  {/* Start / End overlay pill when landmark shares cell with hazard */}
                  {(isStart || isEnd) && topHazard && (
                    <g transform="translate(-14, -14)">
                      <circle r="7.5" fill={isStart ? "#0F5E6B" : "#141C24"} stroke="#FFFFFF" strokeWidth="1.8" />
                      <text y="3" textAnchor="middle" className="fill-white text-[8px] font-mono font-bold">
                        {isStart ? "A" : "B"}
                      </text>
                    </g>
                  )}

                  {/* Landmark caption */}
                  {landmark && (
                    <text
                      y={topHazard || isStart || isEnd ? 27 : 21}
                      textAnchor="middle"
                      filter="url(#labelHalo)"
                      className="fill-[#141C24] text-[10.5px] font-semibold tracking-tight pointer-events-none"
                    >
                      {landmark}
                    </text>
                  )}
                </g>
              );
            })
          )}
        </svg>

        {/* Bottom-left compass + scale micro-detail */}
        <div className="pointer-events-none absolute bottom-3 left-3 hidden sm:flex items-center gap-3 px-2.5 py-1.5 rounded-md bg-[#FAF9F6]/90 border border-[#D9D6CC] text-[10px] font-mono text-[#52606D]">
          <span className="font-semibold text-[#141C24]">N ↑</span>
          <span className="h-3 w-px bg-[#D9D6CC]" />
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-8 h-1 border-b border-x border-[#52606D]" />
            <span>180 m / block</span>
          </div>
        </div>

        {/* Bottom-right live hover/selection coordinate inspector */}
        <div className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-md bg-[#FAF9F6]/95 border border-[#D9D6CC] text-[11px] text-[#141C24] shadow-[0_2px_8px_rgba(20,28,36,0.06)] max-w-[260px]">
          {inspectCell ? (
            <div className="flex flex-col">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold truncate">{getPlaceName(inspectCell[0], inspectCell[1])}</span>
                <span className="font-mono text-[10px] text-[#7B8794]">
                  {inspectCell[0]},{inspectCell[1]}
                </span>
              </div>
              <span className="text-[10px] text-[#52606D]">
                {inspectHazards.length > 0
                  ? `${inspectHazards.length} active alert${inspectHazards.length > 1 ? "s" : ""} · click to add report`
                  : "No active reports · click to flag hazard"}
              </span>
            </div>
          ) : (
            <span className="text-[10px] text-[#52606D]">Click any intersection to report a hazard</span>
          )}
        </div>
      </div>
    </div>
  );
}
