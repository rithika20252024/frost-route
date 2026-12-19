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
  nightMode?: boolean;
  walkerCoords?: [number, number] | null;
  environment?: { tempC: number; refreezeRisk: string; visibility: string; crewStatus: string } | null;
  showShelters?: boolean;
}

const WARM_SHELTERS: { coords: [number, number]; label: string; detail: string }[] = [
  { coords: [0, 0], label: "Market Warming Pavilion", detail: "Heated · Step-free" },
  { coords: [2, 2], label: "Town Square Lobby", detail: "Indoor seating · Accessible" },
  { coords: [4, 0], label: "Oakridge Clinic Atrium", detail: "24/7 refuge · Ramp" },
  { coords: [4, 4], label: "Central Station Hall", detail: "Heated concourse · Lift" },
];

const PAD_X = 96;
const PAD_Y = 70;
const CELL = 114;
const MAP_W = PAD_X * 2 + CELL * 4;
const MAP_H = PAD_Y * 2 + CELL * 4;
const METERS_PER_CELL = 180;

const toX = (gx: number) => PAD_X + gx * CELL;
const toY = (gy: number) => PAD_Y + gy * CELL;

// Main well-lit arterial intersections (North St & Parkside corridor)
const LIT_CORRIDOR: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
  [4, 1], [4, 2], [4, 3], [4, 4],
];

function pathToPoints(path: [number, number][] | undefined, dx = 0, dy = 0): string {
  if (!path || path.length === 0) return "";
  return path.map(([gx, gy]) => `${toX(gx) + dx},${toY(gy) + dy}`).join(" ");
}

function getCalloutPoint(path: [number, number][] | undefined, bias = 0.48): [number, number] | null {
  if (!path || path.length < 2) return null;
  const idx = Math.min(path.length - 1, Math.max(1, Math.floor(path.length * bias)));
  return [toX(path[idx][0]), toY(path[idx][1])];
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
  nightMode = false,
  walkerCoords = null,
  environment = null,
  showShelters = false,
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

  const palette = nightMode
    ? {
        bg: "transparent",
        frame: "#0F172A",
        frameStroke: "#1E293B",
        block: "#162033",
        blockStroke: "#24324A",
        building: "#1E2D45",
        buildingHi: "#263856",
        park: "#122A2E",
        parkStroke: "#1E454A",
        pond: "#0E2D42",
        plaza: "#1C2940",
        roadCasing: "#0A101C",
        road: "#243247",
        roadCenter: "#334766",
        streetText: "#94A3B8",
        landmarkText: "#F1F5F9",
        halo: "#0F172A",
        safeLine: "#22B8CF",
        safeCasing: "#0B1220",
        fastLine: "#F87171",
        fastCasing: "#0B1220",
        nodeFill: "#1E293B",
        nodeStroke: "#64748B",
      }
    : {
        bg: "transparent",
        frame: "#E4E9EE",
        frameStroke: "#D2DAE2",
        block: "#DCE2E8",
        blockStroke: "#CBD4DD",
        building: "#CFD7DF",
        buildingHi: "#C4CDD6",
        park: "#CFE1D4",
        parkStroke: "#B4CEBC",
        pond: "#BCD4E2",
        plaza: "#E5E2D9",
        roadCasing: "#CFD7E0",
        road: "#FFFFFF",
        roadCenter: "#E2E8F0",
        streetText: "#5B6B7C",
        landmarkText: "#0F172A",
        halo: "#FFFFFF",
        safeLine: "#0B6E7F",
        safeCasing: "#FFFFFF",
        fastLine: "#D14334",
        fastCasing: "#FFFFFF",
        nodeFill: "#FFFFFF",
        nodeStroke: "#94A3B8",
      };

  const inspectCell = hoveredCell || selectedCell;
  const inspectHazards = inspectCell ? activeByCell.get(`${inspectCell[0]},${inspectCell[1]}`) || [] : [];

  const safeCallout = showSafest ? getCalloutPoint(safest?.path, 0.5) : null;
  const fastCallout =
    showFastest && fastest && safest && JSON.stringify(fastest.path) !== JSON.stringify(safest.path)
      ? getCalloutPoint(fastest.path, 0.65)
      : null;

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden select-none">
      <svg
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        className="w-full h-full max-h-full transition-colors duration-300"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Interactive neighborhood winter walking map"
      >
        <defs>
          <radialGradient id="lampGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.48" />
            <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </radialGradient>
          <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0F172A" floodOpacity={nightMode ? "0.5" : "0.14"} />
          </filter>
          <filter id="labelHalo" x="-25%" y="-25%" width="150%" height="150%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="dilated" />
            <feFlood floodColor={palette.halo} floodOpacity={nightMode ? "0.9" : "0.88"} result="bg" />
            <feComposite in="bg" in2="dilated" operator="in" result="halo" />
            <feMerge>
              <feMergeNode in="halo" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="parkLines" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
            <line x1="0" y1="0" x2="0" y2="10" stroke={nightMode ? "#26555A" : "#AEC8B6"} strokeWidth="1.2" opacity="0.6" />
          </pattern>
        </defs>

        {/* Map backdrop card */}
        <rect
          x="18"
          y="12"
          width={MAP_W - 36}
          height={MAP_H - 24}
          rx="18"
          fill={palette.frame}
          stroke={palette.frameStroke}
          strokeWidth="1.2"
          className="transition-colors duration-300"
        />

        {/* City blocks */}
        {Array.from({ length: 4 }).map((_, by) =>
          Array.from({ length: 4 }).map((__, bx) => {
            const x = toX(bx) + 16;
            const y = toY(by) + 16;
            const s = CELL - 32;
            const isPark = bx === 0 && by === 3;
            const isPlaza = bx === 1 && by === 1;
            const isMarket = bx === 0 && by === 0;

            return (
              <g key={`blk-${bx}-${by}`}>
                <rect
                  x={x}
                  y={y}
                  width={s}
                  height={s}
                  rx="7"
                  fill={isPark ? palette.park : isPlaza ? palette.plaza : palette.block}
                  stroke={isPark ? palette.parkStroke : palette.blockStroke}
                  strokeWidth="1"
                  className="transition-colors duration-300"
                />
                {isPark ? (
                  <>
                    <rect x={x + 4} y={y + 4} width={s - 8} height={s - 8} rx="5" fill="url(#parkLines)" />
                    <ellipse cx={x + s * 0.6} cy={y + s * 0.56} rx="18" ry="12" fill={palette.pond} />
                    <circle cx={x + s * 0.28} cy={y + s * 0.3} r="8" fill={nightMode ? "#1E4B48" : "#9EC1A9"} />
                    <circle cx={x + s * 0.72} cy={y + s * 0.28} r="6.5" fill={nightMode ? "#1E4B48" : "#9EC1A9"} />
                  </>
                ) : isPlaza ? (
                  <g>
                    <circle cx={x + s / 2} cy={y + s / 2} r="20" fill={palette.building} opacity="0.7" />
                    <circle cx={x + s / 2} cy={y + s / 2} r="10" fill={palette.pond} />
                  </g>
                ) : (
                  <g>
                    <rect
                      x={x + 7}
                      y={y + 7}
                      width={s * 0.42}
                      height={s * (isMarket ? 0.45 : 0.34)}
                      rx="3"
                      fill={palette.buildingHi}
                    />
                    <rect x={x + s * 0.55} y={y + 9} width={s * 0.36} height={s * 0.48} rx="3" fill={palette.building} />
                    <rect x={x + 9} y={y + s * 0.55} width={s * 0.38} height={s * 0.34} rx="3" fill={palette.building} />
                  </g>
                )}
              </g>
            );
          })
        )}

        {/* Street corridors */}
        {Array.from({ length: 5 }).map((_, i) => (
          <g key={`str-h-${i}`}>
            <line
              x1={PAD_X - 24}
              y1={toY(i)}
              x2={MAP_W - PAD_X + 24}
              y2={toY(i)}
              stroke={palette.roadCasing}
              strokeWidth="26"
              strokeLinecap="round"
            />
            <line
              x1={PAD_X - 24}
              y1={toY(i)}
              x2={MAP_W - PAD_X + 24}
              y2={toY(i)}
              stroke={palette.road}
              strokeWidth="21"
              strokeLinecap="round"
              className="transition-colors duration-300"
            />
            <line
              x1={PAD_X - 18}
              y1={toY(i)}
              x2={MAP_W - PAD_X + 18}
              y2={toY(i)}
              stroke={palette.roadCenter}
              strokeWidth="1.2"
              strokeDasharray="6 9"
            />
          </g>
        ))}
        {Array.from({ length: 5 }).map((_, i) => (
          <g key={`str-v-${i}`}>
            <line
              x1={toX(i)}
              y1={PAD_Y - 24}
              x2={toX(i)}
              y2={MAP_H - PAD_Y + 24}
              stroke={palette.roadCasing}
              strokeWidth="26"
              strokeLinecap="round"
            />
            <line
              x1={toX(i)}
              y1={PAD_Y - 24}
              x2={toX(i)}
              y2={MAP_H - PAD_Y + 24}
              stroke={palette.road}
              strokeWidth="21"
              strokeLinecap="round"
              className="transition-colors duration-300"
            />
            <line
              x1={toX(i)}
              y1={PAD_Y - 18}
              x2={toX(i)}
              y2={MAP_H - PAD_Y + 18}
              stroke={palette.roadCenter}
              strokeWidth="1.2"
              strokeDasharray="6 9"
            />
          </g>
        ))}

        {/* Warm amber streetlight glow along lit arterial avenue in Night mode */}
        {nightMode && (
          <g className="pointer-events-none">
            {LIT_CORRIDOR.map(([lx, ly]) => (
              <circle
                key={`lamp-${lx}-${ly}`}
                cx={toX(lx)}
                cy={toY(ly)}
                r="42"
                fill="url(#lampGlow)"
              />
            ))}
          </g>
        )}

        {/* Street labels */}
        {STREETS_X.map((name, i) => (
          <text
            key={`lbl-x-${name}`}
            x={toX(i)}
            y={32}
            textAnchor="middle"
            fill={palette.streetText}
            className="text-[10px] font-mono font-semibold uppercase tracking-widest"
          >
            {name}
          </text>
        ))}
        {STREETS_Y.map((name, i) => (
          <text
            key={`lbl-y-${name}`}
            x={30}
            y={toY(i) + 4}
            textAnchor="start"
            fill={palette.streetText}
            className="text-[10px] font-mono font-semibold uppercase tracking-widest"
          >
            {name.replace(" St", "")}
          </text>
        ))}

        {/* OpenSearch Geo-Radius Overlay */}
        {radiusM && (
          <g className="pointer-events-none">
            <circle
              cx={toX(start[0])}
              cy={toY(start[1])}
              r={(radiusM / METERS_PER_CELL) * CELL}
              fill={palette.safeLine}
              fillOpacity={nightMode ? "0.1" : "0.07"}
              stroke={palette.safeLine}
              strokeWidth="1.8"
              strokeDasharray="7 5"
              strokeOpacity="0.75"
            />
            <text
              x={toX(start[0])}
              y={Math.max(46, toY(start[1]) - (radiusM / METERS_PER_CELL) * CELL - 8)}
              textAnchor="middle"
              fill={palette.safeLine}
              className="text-[10px] font-mono font-semibold"
            >
              {radiusM}m radius
            </text>
          </g>
        )}

        {/* Fastest Route (dashed vermilion) */}
        {showFastest && fastest?.path && fastest.path.length > 1 && (
          <g>
            <polyline
              points={pathToPoints(fastest.path, 4, 4)}
              fill="none"
              stroke={palette.fastCasing}
              strokeWidth="7.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={nightMode ? "0.7" : "0.9"}
            />
            <polyline
              points={pathToPoints(fastest.path, 4, 4)}
              fill="none"
              stroke={palette.fastLine}
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="8 6"
              className="animate-route-march"
            />
          </g>
        )}

        {/* Recommended Safe Walk (glowing solid alpine teal + directional shimmer) */}
        {showSafest && safest?.path && safest.path.length > 1 && (
          <g>
            {nightMode && (
              <polyline
                points={pathToPoints(safest.path, -2, -2)}
                fill="none"
                stroke="#22B8CF"
                strokeWidth="14"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.18"
              />
            )}
            <polyline
              points={pathToPoints(safest.path, -2, -2)}
              fill="none"
              stroke={palette.safeCasing}
              strokeWidth="10.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={pathToPoints(safest.path, -2, -2)}
              fill="none"
              stroke={palette.safeLine}
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={pathToPoints(safest.path, -2, -2)}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="4 16"
              opacity="0.65"
              className="animate-safe-flow"
            />
          </g>
        )}

        {/* Floating On-Map Route Callout Pills */}
        {safeCallout && safest && (
          <g transform={`translate(${safeCallout[0]}, ${safeCallout[1] - 32})`} filter="url(#softShadow)" className="pointer-events-none">
            <rect x="-49" y="-12" width="98" height="22" rx="11" fill={palette.safeLine} />
            <text y="2.5" textAnchor="middle" fill="#FFFFFF" className="text-[9.5px] font-mono font-bold">
              SAFE · {safest.estimatedMinutes}m · {safest.safetyScore}%
            </text>
          </g>
        )}
        {fastCallout && fastest && (
          <g transform={`translate(${fastCallout[0] + 6}, ${fastCallout[1] + 34})`} filter="url(#softShadow)" className="pointer-events-none">
            <rect x="-50" y="-11" width="100" height="21" rx="10.5" fill={palette.fastLine} />
            <text y="2.5" textAnchor="middle" fill="#FFFFFF" className="text-[9px] font-mono font-bold">
              FAST · {fastest.hazardsEncountered} alert{fastest.hazardsEncountered === 1 ? "" : "s"}
            </text>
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
                <circle r="30" fill="transparent" />

                {(isSelected || isHighlightedHazard) && (
                  <circle
                    r={isHighlightedHazard ? 24 : 21}
                    fill="none"
                    stroke={nightMode ? "#F8FAFC" : "#0F172A"}
                    strokeWidth="2.2"
                    strokeDasharray={isSelected ? "4 3" : undefined}
                  />
                )}

                {topHazard && topHazard.confidence >= 0.5 && (
                  <circle
                    r="16"
                    fill={HAZARD_META[topHazard.type].color}
                    opacity="0.32"
                    className="animate-pulse-ring"
                  />
                )}

                {topHazard ? (
                  <g filter="url(#softShadow)">
                    <circle
                      r="12.5"
                      fill={HAZARD_META[topHazard.type].color}
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                    />
                    <text y="3.5" textAnchor="middle" fill="#FFFFFF" className="text-[9px] font-mono font-bold">
                      {Math.round(topHazard.confidence * 100)}
                    </text>
                  </g>
                ) : isStart ? (
                  <g filter="url(#softShadow)">
                    <circle r="13.5" fill={palette.safeLine} stroke="#FFFFFF" strokeWidth="3" />
                    <text y="4" textAnchor="middle" fill="#FFFFFF" className="text-[10.5px] font-mono font-bold">
                      A
                    </text>
                  </g>
                ) : isEnd ? (
                  <g filter="url(#softShadow)">
                    <circle r="13.5" fill={nightMode ? "#F8FAFC" : "#0F172A"} stroke={nightMode ? "#0F172A" : "#FFFFFF"} strokeWidth="3" />
                    <text y="4" textAnchor="middle" fill={nightMode ? "#0F172A" : "#FFFFFF"} className="text-[10.5px] font-mono font-bold">
                      B
                    </text>
                  </g>
                ) : (
                  <circle
                    r={isHovered ? 7.5 : 4.8}
                    fill={isHovered ? palette.safeLine : palette.nodeFill}
                    stroke={isHovered ? "#FFFFFF" : palette.nodeStroke}
                    strokeWidth="2"
                    className="transition-all duration-150"
                  />
                )}

                {(isStart || isEnd) && topHazard && (
                  <g transform="translate(-14, -14)">
                    <circle r="8" fill={isStart ? palette.safeLine : "#0F172A"} stroke="#FFFFFF" strokeWidth="1.8" />
                    <text y="3" textAnchor="middle" fill="#FFFFFF" className="text-[8px] font-mono font-bold">
                      {isStart ? "A" : "B"}
                    </text>
                  </g>
                )}

                {landmark && (
                  <text
                    y={topHazard || isStart || isEnd ? 29 : 22}
                    textAnchor="middle"
                    fill={palette.landmarkText}
                    filter="url(#labelHalo)"
                    className="text-[10.5px] font-semibold tracking-tight pointer-events-none"
                  >
                    {landmark}
                  </text>
                )}
              </g>
            );
          })
        )}
        {/* Warm Indoor Shelters & Accessible Rest Stops Layer */}
        {showShelters && (
          <g className="pointer-events-none">
            {WARM_SHELTERS.map((s) => (
              <g key={s.label} transform={`translate(${toX(s.coords[0]) + 22}, ${toY(s.coords[1]) - 22})`} filter="url(#softShadow)">
                <rect x="-11" y="-11" width="22" height="22" rx="7" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
                <path
                  d="M-4.5 2.5 0 -2.5l4.5 5M-3.5 2.5v3h7v-3"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="-24" y="-26" width="48" height="13" rx="6.5" fill={nightMode ? "#0F172A" : "#FFFFFF"} stroke="#D97706" strokeWidth="0.9" />
                <text y="-17" textAnchor="middle" fill="#D97706" className="text-[7px] font-mono font-bold tracking-wider">
                  WARM
                </text>
              </g>
            ))}
          </g>
        )}

        {/* Live Animated Walker Avatar during Preview Walk */}
        {walkerCoords && (
          <g
            transform={`translate(${toX(walkerCoords[0]) - 2}, ${toY(walkerCoords[1]) - 2})`}
            className="pointer-events-none"
            style={{ transition: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          >
            <circle r="19" fill={palette.safeLine} opacity="0.28" className="animate-pulse-ring" />
            <circle r="10.5" fill={palette.safeLine} stroke="#FFFFFF" strokeWidth="3" filter="url(#softShadow)" />
            <circle r="3.5" fill="#FFFFFF" />
          </g>
        )}
      </svg>

      {/* Top-Left Live Freeze-Risk Telemetry Pill */}
      {environment && (
        <div
          className={`pointer-events-none hidden sm:flex items-center gap-2 absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono border backdrop-blur-md shadow-sm ${
            nightMode
              ? "bg-[#0F172A]/82 border-slate-700/80 text-slate-200"
              : "bg-white/88 border-slate-200/90 text-slate-700"
          }`}
        >
          <span className="font-bold">{environment.tempC > 0 ? `+${environment.tempC}` : environment.tempC}°C</span>
          <span className="opacity-35">·</span>
          <span
            className={
              environment.refreezeRisk === "Severe"
                ? "text-rose-500 font-semibold"
                : environment.refreezeRisk === "High"
                ? "text-amber-500 font-semibold"
                : "text-emerald-600 font-semibold"
            }
          >
            Refreeze: {environment.refreezeRisk}
          </span>
        </div>
      )}

      {/* Floating Inspector Pill when hovering an intersection */}
      {inspectCell && (
        <div
          className={`pointer-events-none hidden sm:flex items-center gap-2.5 absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full text-[11px] shadow-md backdrop-blur-md border animate-panel-rise ${
            nightMode
              ? "bg-[#0F172A]/85 border-slate-700/80 text-slate-100"
              : "bg-white/90 border-slate-200/90 text-slate-900"
          }`}
        >
          <span className="font-semibold">{getPlaceName(inspectCell[0], inspectCell[1])}</span>
          <span className="opacity-35">|</span>
          <span className={nightMode ? "text-slate-300" : "text-slate-600"}>
            {inspectHazards.length > 0
              ? `${inspectHazards.length} active alert${inspectHazards.length > 1 ? "s" : ""} · click to add`
              : "Clear · click to report hazard"}
          </span>
        </div>
      )}
    </div>
  );
}
