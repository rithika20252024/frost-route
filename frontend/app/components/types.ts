export type HazardType = "black_ice" | "unshoveled" | "unlit" | "slush";
export type WalkProfile = "standard" | "stroller" | "senior_night";

export interface Hazard {
  id: string;
  type: HazardType;
  label: string;
  x: number;
  y: number;
  lat?: number;
  lon?: number;
  place?: string;
  confirmations: number;
  cleared: boolean;
  confidence: number;
  updatedAt: number;
  createdAt?: number;
  ageSeconds?: number;
  ttlRemainingSec?: number;
  priorityScore?: number;
  priorityTier?: "P1" | "P2" | "P3" | "Done";
}

export interface EnvironmentInfo {
  tempC: number;
  refreezeRisk: string;
  visibility: string;
  crewStatus: string;
}

export interface EncounteredHazardSummary {
  id: string;
  type: HazardType;
  label: string;
  place?: string;
  confidence: number;
}

export interface RouteComparison {
  safetyGainPts: number;
  extraSteps: number;
  extraMinutes: number;
  avoidedHazards: EncounteredHazardSummary[];
}

export interface RouteInfo {
  path: [number, number][];
  steps: number;
  distanceMeters?: number;
  estimatedMinutes?: number;
  hazardsEncountered: number;
  encounteredHazards?: EncounteredHazardSummary[];
  safetyScore: number;
  lightingPct?: number;
  clearSurfacePct?: number;
  directions?: string[];
}

export interface HazardMetaItem {
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  dotClass: string;
}

export const HAZARD_META: Record<HazardType, HazardMetaItem> = {
  black_ice: {
    label: "Black Ice",
    shortLabel: "Ice",
    color: "#1D4E89",
    bgClass: "bg-[#EBF2F8]",
    textClass: "text-[#174070]",
    borderClass: "border-[#B9CEE3]",
    dotClass: "bg-[#1D4E89]",
  },
  unshoveled: {
    label: "Unshoveled Snow",
    shortLabel: "Snow",
    color: "#A8640A",
    bgClass: "bg-[#FAF2E6]",
    textClass: "text-[#8A5006]",
    borderClass: "border-[#E6CFA8]",
    dotClass: "bg-[#A8640A]",
  },
  unlit: {
    label: "Unlit Street",
    shortLabel: "Dark",
    color: "#3F3D56",
    bgClass: "bg-[#EEEDF2]",
    textClass: "text-[#353349]",
    borderClass: "border-[#CAC8D6]",
    dotClass: "bg-[#3F3D56]",
  },
  slush: {
    label: "Slushy Crossing",
    shortLabel: "Slush",
    color: "#2D6A6A",
    bgClass: "bg-[#E8F2F2]",
    textClass: "text-[#235454]",
    borderClass: "border-[#B8D5D5]",
    dotClass: "bg-[#2D6A6A]",
  },
};

export const WALK_PROFILES: { id: WalkProfile; label: string; hint: string }[] = [
  { id: "standard", label: "Standard", hint: "Balanced ice & snow avoidance" },
  { id: "stroller", label: "Stroller / Wheel", hint: "Prioritizes shoveled, slush-free sidewalks" },
  { id: "senior_night", label: "After Dark", hint: "Prioritizes lit streets & ice-free footing" },
];

export const LANDMARKS: Record<string, string> = {
  "0,0": "Holiday Market",
  "4,4": "Central Station",
  "0,4": "Winter Park",
  "4,0": "Oakridge Clinic",
  "2,2": "Town Square",
};

export const PLACES: { label: string; coords: [number, number] }[] = [
  { label: "Holiday Market", coords: [0, 0] },
  { label: "Winter Park", coords: [0, 4] },
  { label: "Oakridge Clinic", coords: [4, 0] },
  { label: "Town Square", coords: [2, 2] },
  { label: "Central Station", coords: [4, 4] },
];

export const STREETS_X = ["1st Ave", "2nd Ave", "Oak St", "Elm St", "Parkside"];
export const STREETS_Y = ["North St", "Pine St", "Maple St", "Cedar St", "South St"];

export const getPlaceName = (x: number, y: number) =>
  LANDMARKS[`${x},${y}`] || `${STREETS_Y[y].replace(" St", "")} & ${STREETS_X[x]}`;

export function formatAge(ageSeconds?: number): string {
  if (ageSeconds == null) return "just now";
  const mins = Math.round(ageSeconds / 60);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
}

export function formatDuration(seconds?: number): string {
  if (seconds == null || seconds <= 0) return "expiring";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function formatOffsetLabel(offsetSec: number): string {
  if (offsetSec <= 0) return "Now";
  const mins = Math.round(offsetSec / 60);
  if (mins < 60) return `+${mins}m`;
  const hrs = mins / 60;
  return `+${Number.isInteger(hrs) ? hrs : hrs.toFixed(1)}h`;
}
