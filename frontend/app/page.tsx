"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AwsInspector, type ApiTraceEntry } from "./components/AwsInspector";
import { DecayCurve } from "./components/DecayCurve";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { InsightsModal, type AnalyticsData } from "./components/InsightsModal";
import {
  AlertTriangleIcon,
  ChartIcon,
  CheckIcon,
  ClockIcon,
  HazardGlyph,
  LampIcon,
  LayersIcon,
  MoonIcon,
  PlayIcon,
  PlusIcon,
  RadarIcon,
  RefreshIcon,
  ShareIcon,
  ShieldIcon,
  SnowflakeBrandIcon,
  StopIcon,
  SunIcon,
  SwapIcon,
  WalkIcon,
} from "./components/Icons";
import { NeighborhoodMap } from "./components/NeighborhoodMap";
import { ReportDrawer } from "./components/ReportDrawer";
import { WalkAssistantDock } from "./components/WalkAssistantDock";
import {
  HAZARD_META,
  PLACES,
  WALK_PROFILES,
  formatAge,
  formatDuration,
  formatOffsetLabel,
  getPlaceName,
  type EnvironmentInfo,
  type Hazard,
  type HazardType,
  type RouteComparison,
  type RouteInfo,
  type WalkProfile,
} from "./components/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type FeedFilter = "active" | "crew" | "cleared" | "all";
type ScenarioId = "market_rush" | "black_ice_storm" | "after_dark_outage" | "all_cleared";

const SCENARIOS: { id: ScenarioId; label: string }[] = [
  { id: "market_rush", label: "Market Rush" },
  { id: "black_ice_storm", label: "Ice Storm" },
  { id: "after_dark_outage", label: "Lights Out" },
  { id: "all_cleared", label: "All Cleared" },
];

const RADIUS_OPTIONS: (number | null)[] = [null, 360, 600, 900];
const TYPE_FILTERS: (HazardType | "all")[] = ["all", "black_ice", "unshoveled", "unlit", "slush"];

interface SavedTrip {
  id: string;
  label: string;
  startIdx: number;
  endIdx: number;
  profile: WalkProfile;
}

const GRID_ORIGIN_LAT = 43.656;
const GRID_ORIGIN_LON = -79.386;
const STEP_LAT = -0.0022;
const STEP_LON = 0.0028;
const gridToLatLon = (x: number, y: number): [number, number] => [
  Number((GRID_ORIGIN_LAT + y * STEP_LAT).toFixed(5)),
  Number((GRID_ORIGIN_LON + x * STEP_LON).toFixed(5)),
];

export default function Home() {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [fastest, setFastest] = useState<RouteInfo | null>(null);
  const [safest, setSafest] = useState<RouteInfo | null>(null);
  const [comparison, setComparison] = useState<RouteComparison | null>(null);
  const [environment, setEnvironment] = useState<EnvironmentInfo | null>(null);

  const [walkActive, setWalkActive] = useState(false);
  const [walkStep, setWalkStep] = useState(0);

  const [startIdx, setStartIdx] = useState(0);
  const [endIdx, setEndIdx] = useState(4);
  const [profile, setProfile] = useState<WalkProfile>("standard");
  const [nightMode, setNightMode] = useState(false);
  const [offsetSec, setOffsetSec] = useState(0);
  const [radiusM, setRadiusM] = useState<number | null>(null);
  const [scenario, setScenario] = useState<ScenarioId>("market_rush");

  const [showFastest, setShowFastest] = useState(true);
  const [showSafest, setShowSafest] = useState(true);
  const [showShelters, setShowShelters] = useState(false);
  const [showDirections, setShowDirections] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>([]);
  const [traces, setTraces] = useState<ApiTraceEntry[]>([]);

  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null);
  const [hazardType, setHazardType] = useState<HazardType>("black_ice");
  const [hazardLabel, setHazardLabel] = useState("");
  const [hoveredHazardId, setHoveredHazardId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("active");
  const [typeFilter, setTypeFilter] = useState<HazardType | "all">("all");

  const [loading, setLoading] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [storageMode, setStorageMode] = useState<"dynamodb" | "local_memory" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [assistantOpen, setAssistantOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [assistantReply, setAssistantReply] = useState<{ answer: string; poweredBy: string } | null>(null);
  const [asking, setAsking] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const tracedFetch = useCallback(async (path: string, init?: RequestInit) => {
    const method = init?.method || "GET";
    const t0 = performance.now();
    const res = await fetch(`${API_URL}${path}`, init);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    const entry: ApiTraceEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      method,
      path,
      status: res.status,
      ms,
      at: new Date().toLocaleTimeString([], { hour12: false }),
    };
    setTraces((prev) => [entry, ...prev].slice(0, 18));
    return res;
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const start = PLACES[startIdx].coords;
      const end = PLACES[endIdx].coords;
      const [nearLat, nearLon] = gridToLatLon(start[0], start[1]);
      const query = new URLSearchParams({ offsetSec: String(offsetSec) });
      if (radiusM !== null) {
        query.set("nearLat", String(nearLat));
        query.set("nearLon", String(nearLon));
        query.set("radiusM", String(radiusM));
      }

      const [hRes, rRes] = await Promise.all([
        tracedFetch(`/hazards?${query.toString()}`),
        tracedFetch(`/route`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ start, end, profile, offsetSec }),
        }),
      ]);
      if (!hRes.ok || !rRes.ok) throw new Error("API returned non-OK status");
      const hData = await hRes.json();
      const rData = await rRes.json();
      setHazards(hData.hazards || []);
      setFastest(rData.fastest || null);
      setSafest(rData.safest || null);
      setComparison(rData.comparison || null);
      setStorageMode(hData.storageMode || null);
      setEnvironment(hData.environment || null);
      setApiOnline(true);
    } catch (err) {
      console.error("Failed to fetch FrostRoute data:", err);
      setApiOnline(false);
    }
  }, [startIdx, endIdx, profile, offsetSec, radiusM, tracedFetch]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const start = PLACES[startIdx].coords;
        const end = PLACES[endIdx].coords;
        const [nearLat, nearLon] = gridToLatLon(start[0], start[1]);
        const query = new URLSearchParams({ offsetSec: String(offsetSec) });
        if (radiusM !== null) {
          query.set("nearLat", String(nearLat));
          query.set("nearLon", String(nearLon));
          query.set("radiusM", String(radiusM));
        }

        const [hRes, rRes] = await Promise.all([
          tracedFetch(`/hazards?${query.toString()}`),
          tracedFetch(`/route`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start, end, profile, offsetSec }),
          }),
        ]);
        if (!active) return;
        if (!hRes.ok || !rRes.ok) throw new Error("API returned non-OK status");
        const hData = await hRes.json();
        const rData = await rRes.json();
        if (!active) return;
        setHazards(hData.hazards || []);
        setFastest(rData.fastest || null);
        setSafest(rData.safest || null);
        setComparison(rData.comparison || null);
        setStorageMode(hData.storageMode || null);
        setEnvironment(hData.environment || null);
        setApiOnline(true);
      } catch (err) {
        if (!active) return;
        console.error("Failed to fetch FrostRoute data:", err);
        setApiOnline(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [startIdx, endIdx, profile, offsetSec, radiusM, tracedFetch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedCell(null);
        setInspectorOpen(false);
        setInsightsOpen(false);
        setAssistantOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Load saved favorite trips from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem("frostroute:savedTrips");
      if (raw) {
        const parsed = JSON.parse(raw) as SavedTrip[];
        if (Array.isArray(parsed)) {
          queueMicrotask(() => setSavedTrips(parsed.slice(0, 4)));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openInsights = async () => {
    setInsightsOpen(true);
    try {
      const s = PLACES[startIdx].coords;
      const e = PLACES[endIdx].coords;
      const res = await tracedFetch(
        `/analytics?offsetSec=${offsetSec}&sx=${s[0]}&sy=${s[1]}&ex=${e[0]}&ey=${e[1]}`
      );
      if (res.ok) {
        setAnalytics(await res.json());
      }
    } catch {
      // Leave null if offline
    }
  };

  const saveCurrentTrip = () => {
    const id = `${startIdx}-${endIdx}-${profile}`;
    if (savedTrips.some((t) => t.id === id)) {
      showToast("Trip already saved");
      return;
    }
    const shortProfile = profile === "senior_night" ? "Night" : profile === "stroller" ? "Stroller" : "Std";
    const next: SavedTrip[] = [
      { id, label: `${PLACES[startIdx].label.split(" ")[0]}→${PLACES[endIdx].label.split(" ")[0]} · ${shortProfile}`, startIdx, endIdx, profile },
      ...savedTrips,
    ].slice(0, 4);
    setSavedTrips(next);
    try {
      localStorage.setItem("frostroute:savedTrips", JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    showToast("Saved trip shortcut");
  };

  const removeSavedTrip = (id: string) => {
    const next = savedTrips.filter((t) => t.id !== id);
    setSavedTrips(next);
    try {
      localStorage.setItem("frostroute:savedTrips", JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const selectProfile = (next: WalkProfile) => {
    setProfile(next);
    if (next === "senior_night") {
      setNightMode(true);
    } else if (nightMode) {
      setNightMode(false);
    }
  };

  const setStartSafe = (idx: number) => {
    setStartIdx(idx);
    if (idx === endIdx) setEndIdx(idx === 4 ? 0 : 4);
  };

  const setEndSafe = (idx: number) => {
    setEndIdx(idx);
    if (idx === startIdx) setStartIdx(idx === 0 ? 4 : 0);
  };

  const swapPlaces = () => {
    setStartIdx(endIdx);
    setEndIdx(startIdx);
  };

  const reportHazard = async () => {
    if (!selectedCell) return;
    setLoading(true);
    try {
      const place = getPlaceName(selectedCell[0], selectedCell[1]);
      const res = await tracedFetch(`/hazards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: hazardType,
          label: hazardLabel.trim() || `${HAZARD_META[hazardType].label} near ${place}`,
          x: selectedCell[0],
          y: selectedCell[1],
        }),
      });
      if (!res.ok) throw new Error("Post failed");
      setHazardLabel("");
      setSelectedCell(null);
      setOffsetSec(0);
      await fetchAll();
      showToast(`Posted ${HAZARD_META[hazardType].label.toLowerCase()} alert at ${place}`);
    } catch {
      showToast("Could not post alert — check API connection");
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (h: Hazard, action: "confirm" | "clear") => {
    setLoading(true);
    try {
      const res = await tracedFetch(`/hazards/${h.id}/${action}`, { method: "POST" });
      if (!res.ok) throw new Error("Action failed");
      await fetchAll();
      showToast(
        action === "clear"
          ? `Cleared ${h.place || getPlaceName(h.x, h.y)} — rerouting live`
          : `Confirmed report — confidence refreshed`
      );
    } catch {
      showToast("Action failed — check API connection");
    } finally {
      setLoading(false);
    }
  };

  const loadScenario = async (next: ScenarioId) => {
    setLoading(true);
    setScenario(next);
    try {
      const res = await tracedFetch(`/demo/scenario`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: next }),
      });
      if (!res.ok) throw new Error("Scenario failed");
      setOffsetSec(0);
      setSelectedCell(null);
      if (next === "after_dark_outage") setNightMode(true);
      await fetchAll();
      const label = SCENARIOS.find((s) => s.id === next)?.label ?? next;
      showToast(`Loaded "${label}" scenario`);
    } catch {
      showToast("Could not switch scenario");
    } finally {
      setLoading(false);
    }
  };

  const copySafeRoute = async () => {
    if (!safest) return;
    const fromName = PLACES[startIdx].label;
    const toName = PLACES[endIdx].label;
    const profileName = WALK_PROFILES.find((p) => p.id === profile)?.label ?? profile;
    const lines = [
      `FrostRoute Safe Walk: ${fromName} → ${toName}`,
      `Profile: ${profileName} | Safety: ${safest.safetyScore}% | ~${safest.estimatedMinutes} min (${safest.steps} blocks)`,
      `Fastest route safety: ${fastest?.safetyScore ?? "—"}% (${fastest?.hazardsEncountered ?? 0} hazard(s))`,
      "",
      ...(safest.directions || []).map((d, i) => `${i + 1}. ${d}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast("Copied accessible route summary");
    } catch {
      showToast("Clipboard unavailable");
    }
  };

  const askAssistant = async (qOverride?: string) => {
    const q = (qOverride ?? question).trim();
    if (!q) return;
    setAsking(true);
    try {
      const res = await tracedFetch(`/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          start: PLACES[startIdx].coords,
          end: PLACES[endIdx].coords,
          profile,
          offsetSec,
        }),
      });
      const data = await res.json();
      setAssistantReply(data);
    } catch {
      setAssistantReply({
        answer: "Unable to reach the API. Start locally with python backend/src/local_server.py.",
        poweredBy: "Offline",
      });
    } finally {
      setAsking(false);
    }
  };

  // Live Walk Simulator loop (steps walker block-by-block along safest path)
  useEffect(() => {
    if (!walkActive || !safest?.path || safest.path.length < 2) return;
    const maxStep = safest.path.length - 1;
    const timer = setInterval(() => {
      setWalkStep((prev) => {
        if (prev >= maxStep) {
          setWalkActive(false);
          showToast(`Arrived safely at ${PLACES[endIdx].label}`);
          return maxStep;
        }
        return prev + 1;
      });
    }, 1150);
    return () => clearInterval(timer);
  }, [walkActive, safest, endIdx, showToast]);

  const toggleWalkSim = () => {
    if (walkActive) {
      setWalkActive(false);
      return;
    }
    if (!safest?.path || safest.path.length < 2) return;
    setWalkStep(0);
    setWalkActive(true);
    showToast("Live walk preview started");
  };

  const copyCheckIn = async () => {
    if (!safest?.path || safest.path.length === 0) return;
    const idx = Math.min(walkStep, safest.path.length - 1);
    const [cx, cy] = safest.path[idx];
    const remainingSteps = Math.max(0, safest.path.length - 1 - idx);
    const remainingMin = Math.max(
      1,
      Math.round(((safest.estimatedMinutes || 10) * remainingSteps) / Math.max(1, safest.steps))
    );
    const msg = `FrostRoute Check-In: Walking from ${PLACES[startIdx].label} to ${PLACES[endIdx].label} (${safest.safetyScore}% safe). Currently at ${getPlaceName(cx, cy)}, ~${remainingSteps === 0 ? 0 : remainingMin} min left.`;
    try {
      await navigator.clipboard.writeText(msg);
      showToast("Copied live safety check-in message");
    } catch {
      showToast("Clipboard unavailable");
    }
  };

  const activeHazards = hazards.filter((h) => !h.cleared && h.confidence > 0.05);
  const crewHazards = [...activeHazards].sort(
    (a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0)
  );
  const clearedHazards = hazards.filter((h) => h.cleared || h.confidence <= 0.05);
  const tabHazards =
    feedFilter === "active"
      ? activeHazards
      : feedFilter === "crew"
      ? crewHazards
      : feedFilter === "cleared"
      ? clearedHazards
      : hazards;
  const visibleHazards =
    typeFilter === "all" ? tabHazards : tabHazards.filter((h) => h.type === typeFilter);

  const walkerCoords: [number, number] | null =
    walkActive && safest?.path && safest.path.length > 0
      ? safest.path[Math.min(walkStep, safest.path.length - 1)]
      : null;

  const glass = nightMode
    ? "bg-[#0F172A]/82 border-slate-700/75 text-slate-100 shadow-[0_12px_36px_rgba(0,0,0,0.45)]"
    : "bg-white/86 border-slate-200/90 text-slate-900 shadow-[0_10px_30px_rgba(15,23,42,0.08)]";

  const muted = nightMode ? "text-slate-400" : "text-slate-500";
  const subtleBg = nightMode ? "bg-slate-800/75 border-slate-700/80" : "bg-slate-100/90 border-slate-200/80";

  return (
    <ErrorBoundary>
      <div
        className={`relative min-h-screen lg:h-screen lg:overflow-hidden flex flex-col transition-colors duration-300 ${
          nightMode ? "map-bg-night text-slate-100" : "map-bg-day text-slate-900"
        }`}
      >
        {/* Full-bleed Map Canvas behind floating panels on desktop */}
        <div className="hidden lg:block fixed inset-0 z-0 pt-16 pb-3 px-[336px]">
          <NeighborhoodMap
            hazards={hazards}
            fastest={fastest}
            safest={safest}
            start={PLACES[startIdx].coords}
            end={PLACES[endIdx].coords}
            selectedCell={selectedCell}
            onSelectCell={setSelectedCell}
            showFastest={showFastest}
            showSafest={showSafest}
            hoveredHazardId={hoveredHazardId}
            radiusM={radiusM}
            nightMode={nightMode}
            walkerCoords={walkerCoords}
            environment={environment}
            showShelters={showShelters}
          />
        </div>

        {/* Live Turn-by-Turn Guidance Banner during Walk Simulation */}
        {walkActive && safest && (
          <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-40 w-[min(92vw,420px)] animate-panel-rise">
            <div className="rounded-2xl bg-[#0B6E7F] text-white px-4 py-3 shadow-2xl border border-white/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-100">
                  Live Walk · Step {Math.min(walkStep + 1, safest.directions?.length ?? 1)} / {safest.directions?.length ?? 1}
                </span>
                <button
                  onClick={copyCheckIn}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-semibold transition"
                >
                  <ShieldIcon className="w-3 h-3" />
                  Check-In
                </button>
              </div>
              <div className="text-xs font-semibold leading-snug">
                {safest.directions?.[Math.min(walkStep, (safest.directions?.length ?? 1) - 1)] || "Walking safely…"}
              </div>
              <div className="h-1 w-full rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-white transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.round(((walkStep + 1) / Math.max(1, safest.path.length)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Toast notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-medium shadow-xl backdrop-blur-md animate-panel-rise ${
              nightMode
                ? "bg-slate-100 text-slate-900"
                : "bg-slate-900 text-white"
            }`}
          >
            {toast}
          </div>
        )}

        {/* FLOATING TOP COMMAND BAR */}
        <header className="sticky lg:fixed top-0 inset-x-0 z-30 p-3 pointer-events-none">
          <div
            className={`pointer-events-auto max-w-[1600px] mx-auto h-12 px-3 rounded-2xl border backdrop-blur-xl flex items-center justify-between gap-2 transition-colors ${glass}`}
          >
            {/* Brand */}
            <div className="flex items-center gap-2.5 min-w-0 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-[#0B6E7F] text-white flex items-center justify-center shadow-sm">
                <SnowflakeBrandIcon className="w-4 h-4" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-[14px] font-bold tracking-tight">FrostRoute</span>
                <span className={`hidden xl:inline text-[11px] ${muted}`}>
                  Safe Winter Navigator
                </span>
              </div>
            </div>

            {/* Center Mobility Profile Switcher */}
            <div className={`hidden md:flex items-center gap-0.5 p-0.5 rounded-xl border ${subtleBg}`}>
              {WALK_PROFILES.map((p) => {
                const active = profile === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => selectProfile(p.id)}
                    aria-pressed={active}
                    className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition ${
                      active
                        ? nightMode
                          ? "bg-[#0B6E7F] text-white shadow-sm"
                          : "bg-white text-[#0B6E7F] shadow-sm"
                        : nightMode
                        ? "text-slate-300 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={scenario}
                onChange={(e) => loadScenario(e.target.value as ScenarioId)}
                disabled={loading}
                aria-label="Load demo scenario"
                className={`hidden sm:block px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer focus:outline-none ${
                  nightMode
                    ? "bg-slate-800 border-slate-700 text-slate-100"
                    : "bg-white/90 border-slate-200 text-slate-800"
                }`}
              >
                {SCENARIOS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>

              <button
                onClick={() => setNightMode((v) => !v)}
                aria-label={nightMode ? "Switch to daylight map" : "Switch to night map"}
                title={nightMode ? "Daylight map" : "After-dark map"}
                className={`p-1.5 rounded-xl border transition ${
                  nightMode
                    ? "bg-amber-400/15 border-amber-400/40 text-amber-300 hover:bg-amber-400/25"
                    : "bg-white/90 border-slate-200 text-slate-600 hover:text-slate-900"
                }`}
              >
                {nightMode ? <SunIcon className="w-4 h-4" /> : <MoonIcon className="w-4 h-4" />}
              </button>

              <button
                onClick={openInsights}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition ${
                  nightMode
                    ? "bg-slate-800 border-slate-700 text-slate-100 hover:border-cyan-400/50"
                    : "bg-white/90 border-slate-200 text-slate-800 hover:border-[#0B6E7F]/50"
                }`}
                title="Corridor analytics & 311 CSV export"
              >
                <ChartIcon className="w-3.5 h-3.5 text-[#0B6E7F]" />
                <span className="hidden xl:inline">Insights</span>
              </button>

              <button
                onClick={() => setInspectorOpen(true)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition ${
                  nightMode
                    ? "bg-slate-800 border-slate-700 text-slate-100 hover:border-cyan-400/50"
                    : "bg-white/90 border-slate-200 text-slate-800 hover:border-[#0B6E7F]/50"
                }`}
              >
                <LayersIcon className="w-3.5 h-3.5 text-[#22B8CF]" />
                <span className="hidden sm:inline">AWS Stack</span>
              </button>

              <button
                onClick={() => loadScenario("market_rush")}
                disabled={loading}
                title="Reset demo"
                aria-label="Reset demo"
                className={`p-1.5 rounded-xl border transition disabled:opacity-50 ${
                  nightMode
                    ? "bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                    : "bg-white/90 border-slate-200 text-slate-600 hover:text-slate-900"
                }`}
              >
                <RefreshIcon className="w-3.5 h-3.5" />
              </button>

              <div
                className={`w-2.5 h-2.5 rounded-full ml-1 ${
                  apiOnline === true
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]"
                    : apiOnline === false
                    ? "bg-rose-500"
                    : "bg-slate-400"
                }`}
                title={apiOnline ? "API Online" : apiOnline === false ? "API Offline" : "Connecting"}
              />
            </div>
          </div>
        </header>

        {/* Offline Banner */}
        {apiOnline === false && (
          <div className="relative z-40 lg:fixed lg:top-16 lg:left-1/2 lg:-translate-x-1/2 mx-3 lg:mx-0 px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2 shadow-md">
            <AlertTriangleIcon className="w-4 h-4 shrink-0" />
            <span>
              API offline at <code className="font-mono">{API_URL}</code> — run{" "}
              <code className="font-mono font-semibold">python backend/src/local_server.py</code>
            </span>
          </div>
        )}

        {/* MOBILE/TABLET MAP + CONTROLS */}
        <div className="lg:hidden px-3 space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {WALK_PROFILES.map((p) => (
              <button
                key={p.id}
                onClick={() => selectProfile(p.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 border transition ${
                  profile === p.id
                    ? "bg-[#0B6E7F] border-[#0B6E7F] text-white"
                    : nightMode
                    ? "bg-slate-800 border-slate-700 text-slate-300"
                    : "bg-white border-slate-200 text-slate-700"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="h-[360px] rounded-2xl overflow-hidden">
            <NeighborhoodMap
              hazards={hazards}
              fastest={fastest}
              safest={safest}
              start={PLACES[startIdx].coords}
              end={PLACES[endIdx].coords}
              selectedCell={selectedCell}
              onSelectCell={setSelectedCell}
              showFastest={showFastest}
              showSafest={showSafest}
              hoveredHazardId={hoveredHazardId}
              radiusM={radiusM}
              nightMode={nightMode}
            />
          </div>
        </div>

        {/* FLOATING LEFT TRIP & ALGORITHM PANEL */}
        <aside className="relative lg:fixed lg:top-[72px] lg:left-3 lg:bottom-3 lg:w-[316px] z-20 p-3 lg:p-0 flex flex-col">
          <div
            className={`flex-1 rounded-2xl border backdrop-blur-xl overflow-y-auto p-4 space-y-4 transition-colors ${glass}`}
          >
            {/* Origin / Destination */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${muted}`}>
                  Route
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={saveCurrentTrip}
                    className={`text-[11px] font-medium transition ${
                      nightMode ? "text-slate-300 hover:text-cyan-300" : "text-slate-500 hover:text-[#0B6E7F]"
                    }`}
                  >
                    + Save
                  </button>
                  <button
                    onClick={swapPlaces}
                    className={`flex items-center gap-1 text-[11px] font-medium transition ${
                      nightMode ? "text-slate-300 hover:text-cyan-300" : "text-slate-500 hover:text-[#0B6E7F]"
                    }`}
                  >
                    <SwapIcon className="w-3.5 h-3.5" />
                    Swap
                  </button>
                </div>
              </div>
              {savedTrips.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {savedTrips.map((t) => (
                    <span
                      key={t.id}
                      className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full border text-[10px] font-mono transition ${
                        nightMode
                          ? "bg-slate-800/80 border-slate-700 text-slate-300"
                          : "bg-slate-50 border-slate-200 text-slate-600"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setStartIdx(t.startIdx);
                          setEndIdx(t.endIdx);
                          selectProfile(t.profile);
                        }}
                        className="hover:text-[#0B6E7F] transition"
                      >
                        {t.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSavedTrip(t.id)}
                        aria-label={`Remove saved trip ${t.label}`}
                        className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center opacity-55 hover:opacity-100 hover:bg-slate-500/20 transition"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#0B6E7F] text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                    A
                  </span>
                  <select
                    value={startIdx}
                    onChange={(e) => setStartSafe(Number(e.target.value))}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B6E7F]/35 ${
                      nightMode
                        ? "bg-slate-900/90 border-slate-700 text-slate-100"
                        : "bg-slate-50 border-slate-200 text-slate-900"
                    }`}
                  >
                    {PLACES.map((p, i) => (
                      <option key={p.label} value={i}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      nightMode ? "bg-slate-100 text-slate-900" : "bg-slate-900 text-white"
                    }`}
                  >
                    B
                  </span>
                  <select
                    value={endIdx}
                    onChange={(e) => setEndSafe(Number(e.target.value))}
                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0B6E7F]/35 ${
                      nightMode
                        ? "bg-slate-900/90 border-slate-700 text-slate-100"
                        : "bg-slate-50 border-slate-200 text-slate-900"
                    }`}
                  >
                    {PLACES.map((p, i) => (
                      <option key={p.label} value={i}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Hero Safety Comparison Card */}
            <div
              className={`rounded-2xl border p-3.5 space-y-3 ${
                nightMode
                  ? "bg-cyan-950/35 border-cyan-500/30"
                  : "bg-gradient-to-br from-[#EDF6F8] to-[#F7FBFC] border-[#0B6E7F]/25"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${nightMode ? "text-cyan-300" : "text-[#0B6E7F]"}`}>
                    <WalkIcon className="w-3.5 h-3.5" />
                    <span>{WALK_PROFILES.find((p) => p.id === profile)?.label}</span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-bold tracking-tight font-mono">
                      {safest ? `${safest.safetyScore}%` : "—"}
                    </span>
                    <span className={`text-[11px] font-medium ${muted}`}>safe</span>
                  </div>
                </div>
                {comparison && comparison.safetyGainPts > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-mono font-bold">
                    +{comparison.safetyGainPts} pts
                  </span>
                )}
              </div>

              {/* Layer toggles + compact metrics */}
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className={nightMode ? "text-slate-200" : "text-slate-700"}>
                  {safest?.estimatedMinutes ?? "—"} min · {safest?.steps ?? "—"} blk
                </span>
                <span className="flex items-center gap-1">
                  <LampIcon className="w-3 h-3 text-amber-500" />
                  {safest?.lightingPct ?? 100}% lit
                </span>
              </div>

              {/* Micro bars */}
              {safest && (
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Safety", val: safest.safetyScore },
                    { label: "Lit", val: safest.lightingPct ?? 100 },
                    { label: "Clear", val: safest.clearSurfacePct ?? 100 },
                  ].map((m) => (
                    <div key={m.label} className="space-y-1">
                      <div className={`flex justify-between text-[9.5px] font-mono ${muted}`}>
                        <span>{m.label}</span>
                        <span>{m.val}%</span>
                      </div>
                      <div className={`h-1.5 rounded-full overflow-hidden ${nightMode ? "bg-slate-700/80" : "bg-[#0B6E7F]/15"}`}>
                        <div
                          className="h-full rounded-full bg-[#0B6E7F] transition-all duration-300"
                          style={{ width: `${m.val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Explainable detour chips */}
              {comparison && comparison.avoidedHazards.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {comparison.avoidedHazards.slice(0, 3).map((ah) => (
                    <button
                      key={ah.id}
                      type="button"
                      onMouseEnter={() => setHoveredHazardId(ah.id)}
                      onMouseLeave={() => setHoveredHazardId(null)}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-medium transition ${
                        nightMode
                          ? "bg-slate-900/70 border-slate-700 text-slate-200 hover:border-cyan-400"
                          : "bg-white border-slate-200 text-slate-700 hover:border-[#0B6E7F]"
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: HAZARD_META[ah.type].color }}
                      />
                      <span className="truncate max-w-[165px]">
                        Avoids {ah.place || HAZARD_META[ah.type].shortLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Action row */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10 text-[11px]">
                <button
                  onClick={toggleWalkSim}
                  disabled={!safest || safest.steps === 0}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition disabled:opacity-40 ${
                    walkActive
                      ? "bg-[#D14334] text-white hover:bg-[#b5372a]"
                      : "bg-[#0B6E7F] text-white hover:bg-[#095967]"
                  }`}
                >
                  {walkActive ? <StopIcon className="w-3 h-3" /> : <PlayIcon className="w-3 h-3" />}
                  {walkActive ? "Stop" : "Preview Walk"}
                </button>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setShowDirections((v) => !v)}
                    className={`font-semibold transition ${nightMode ? "text-cyan-300 hover:underline" : "text-[#0B6E7F] hover:underline"}`}
                  >
                    {showDirections ? "Hide" : "Steps"}
                  </button>
                  <button
                    onClick={copySafeRoute}
                    disabled={!safest}
                    className={`inline-flex items-center gap-1 font-medium transition disabled:opacity-40 ${
                      nightMode ? "text-slate-300 hover:text-white" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ShareIcon className="w-3 h-3" />
                    Copy
                  </button>
                </div>
              </div>

              {showDirections && safest?.directions && (
                <ol className={`space-y-1 pl-3.5 border-l-2 border-[#0B6E7F]/40 text-[11px] ${nightMode ? "text-slate-300" : "text-slate-600"}`}>
                  {safest.directions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              )}
            </div>

            {/* Fastest Comparison Pill + Layer toggles */}
            <div className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${subtleBg}`}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 border-t-2 border-dashed border-[#D14334] shrink-0" />
                <div className="truncate">
                  <div className="text-[11px] font-semibold">Fastest Route</div>
                  <div className={`text-[10px] font-mono ${muted}`}>
                    {fastest ? `${fastest.safetyScore}% · ${fastest.hazardsEncountered} alert${fastest.hazardsEncountered === 1 ? "" : "s"}` : "—"}
                  </div>
                </div>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => setShowSafest((v) => !v)}
                  aria-pressed={showSafest}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition ${
                    showSafest
                      ? "bg-[#0B6E7F] text-white"
                      : nightMode
                      ? "bg-slate-900 text-slate-400"
                      : "bg-white text-slate-400"
                  }`}
                >
                  Safe
                </button>
                <button
                  onClick={() => setShowFastest((v) => !v)}
                  aria-pressed={showFastest}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition ${
                    showFastest
                      ? "bg-[#D14334] text-white"
                      : nightMode
                      ? "bg-slate-900 text-slate-400"
                      : "bg-white text-slate-400"
                  }`}
                >
                  Fast
                </button>
                <button
                  onClick={() => setShowShelters((v) => !v)}
                  aria-pressed={showShelters}
                  title="Toggle warm indoor shelters"
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition ${
                    showShelters
                      ? "bg-amber-500 text-white"
                      : nightMode
                      ? "bg-slate-900 text-slate-400"
                      : "bg-white text-slate-400"
                  }`}
                >
                  Warm
                </button>
              </div>
            </div>

            {/* Time Decay Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1 ${muted}`}>
                  <ClockIcon className="w-3 h-3" />
                  Decay Preview
                </span>
                <span className="text-[11px] font-mono font-bold text-[#0B6E7F]">
                  {formatOffsetLabel(offsetSec)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10800}
                step={900}
                value={offsetSec}
                onChange={(e) => setOffsetSec(Number(e.target.value))}
                aria-label="Preview hazard decay forward in time"
                className={`w-full fr-slider ${nightMode ? "bg-slate-700" : "bg-slate-200"}`}
              />
              <div className={`flex justify-between text-[10px] font-mono ${muted}`}>
                {[
                  { v: 0, l: "Now" },
                  { v: 3600, l: "+1h" },
                  { v: 5400, l: "+90m" },
                  { v: 10800, l: "+3h" },
                ].map((t) => (
                  <button
                    key={t.v}
                    onClick={() => setOffsetSec(t.v)}
                    className={`hover:text-[#0B6E7F] transition ${offsetSec === t.v ? "text-[#0B6E7F] font-bold" : ""}`}
                  >
                    {t.l}
                  </button>
                ))}
              </div>
              <DecayCurve hazards={hazards} offsetSec={offsetSec} nightMode={nightMode} />
            </div>

            {/* Geo-Radius Filter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-mono font-semibold uppercase tracking-wider flex items-center gap-1 ${muted}`}>
                  <RadarIcon className="w-3 h-3 text-[#0B6E7F]" />
                  Geo-Radius
                </span>
                <span className={`text-[10px] font-mono ${muted}`}>
                  {radiusM ? `${radiusM}m from A` : "All"}
                </span>
              </div>
              <div className={`grid grid-cols-4 gap-1 p-0.5 rounded-xl border ${subtleBg}`}>
                {RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={String(opt)}
                    onClick={() => setRadiusM(opt)}
                    className={`py-1 rounded-lg text-[10px] font-mono font-medium transition ${
                      radiusM === opt
                        ? nightMode
                          ? "bg-[#0B6E7F] text-white shadow-sm"
                          : "bg-white text-[#0B6E7F] shadow-sm font-bold"
                        : muted
                    }`}
                  >
                    {opt === null ? "All" : `${opt}m`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* FLOATING RIGHT FIELD REPORTS PANEL */}
        <aside className="relative lg:fixed lg:top-[72px] lg:right-3 lg:bottom-3 lg:w-[316px] z-20 p-3 lg:p-0 flex flex-col">
          <div className={`flex-1 rounded-2xl border backdrop-blur-xl flex flex-col overflow-hidden transition-colors ${glass}`}>
            <div className={`p-3.5 border-b space-y-2.5 ${nightMode ? "border-slate-700/75" : "border-slate-200/80"}`}>
              <div className="flex items-center justify-between">
                <h2 className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${muted}`}>
                  Field Reports
                </h2>
                <span className={`text-[10px] font-mono ${muted}`}>
                  {activeHazards.length} live · {clearedHazards.length} cleared
                </span>
              </div>

              <div className={`grid grid-cols-4 gap-1 p-0.5 rounded-xl border ${subtleBg}`}>
                {(
                  [
                    { id: "active", label: "Active" },
                    { id: "crew", label: "Crew" },
                    { id: "cleared", label: "Cleared" },
                    { id: "all", label: "All" },
                  ] as { id: FeedFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setFeedFilter(tab.id)}
                    className={`py-1 rounded-lg text-[10.5px] font-semibold transition ${
                      feedFilter === tab.id
                        ? nightMode
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-white text-slate-900 shadow-sm"
                        : muted
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Hazard Type Quick Filter Chips */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {TYPE_FILTERS.map((tf) => {
                  const active = typeFilter === tf;
                  return (
                    <button
                      key={tf}
                      onClick={() => setTypeFilter(tf)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 border transition ${
                        active
                          ? "bg-[#0B6E7F] border-[#0B6E7F] text-white"
                          : nightMode
                          ? "bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {tf === "all" ? "All types" : HAZARD_META[tf].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 max-h-[460px] lg:max-h-none">
              {visibleHazards.length === 0 ? (
                <div className={`p-6 text-center text-xs ${muted}`}>
                  No matching reports. Click any intersection on the map to add one.
                </div>
              ) : (
                visibleHazards.map((h) => {
                  const meta = HAZARD_META[h.type];
                  const pct = Math.round(h.confidence * 100);
                  const isInactive = h.cleared || pct <= 5;
                  return (
                    <article
                      key={h.id}
                      onMouseEnter={() => setHoveredHazardId(h.id)}
                      onMouseLeave={() => setHoveredHazardId(null)}
                      className={`rounded-xl border p-3 transition ${
                        isInactive
                          ? nightMode
                            ? "opacity-50 bg-slate-900/40 border-slate-800"
                            : "opacity-55 bg-slate-50 border-slate-200/70"
                          : nightMode
                          ? "bg-slate-900/60 border-slate-700/80 hover:border-cyan-400/50"
                          : "bg-white/95 border-slate-200/90 hover:border-[#0B6E7F]/45 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold text-white"
                              style={{ backgroundColor: meta.color }}
                            >
                              <HazardGlyph type={h.type} className="w-2.5 h-2.5" />
                              {meta.shortLabel}
                            </span>
                            {feedFilter === "crew" && h.priorityTier && h.priorityTier !== "Done" && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-bold ${
                                  h.priorityTier === "P1"
                                    ? "bg-rose-500/15 text-rose-500"
                                    : h.priorityTier === "P2"
                                    ? "bg-amber-500/15 text-amber-600"
                                    : "bg-slate-500/15 text-slate-500"
                                }`}
                              >
                                {h.priorityTier} · {h.priorityScore}
                              </span>
                            )}
                            <span className={`text-[10px] font-mono ${muted}`}>
                              {formatAge(h.ageSeconds)}
                            </span>
                          </div>
                          <p className="text-[12px] font-semibold leading-snug mt-1.5">
                            {h.label}
                          </p>
                          <div className={`text-[10.5px] mt-0.5 truncate ${muted}`}>
                            {h.place || getPlaceName(h.x, h.y)} · {h.confirmations} conf
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-sm font-bold">
                            {h.cleared ? "0%" : `${pct}%`}
                          </div>
                          <div className={`text-[9px] font-mono ${muted}`}>
                            {h.cleared ? "cleared" : `TTL ${formatDuration(h.ttlRemainingSec)}`}
                          </div>
                        </div>
                      </div>

                      <div className={`mt-2 h-1 w-full rounded-full overflow-hidden ${nightMode ? "bg-slate-800" : "bg-slate-100"}`}>
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${h.cleared ? 0 : pct}%`, backgroundColor: meta.color }}
                        />
                      </div>

                      {!h.cleared && (
                        <div className="flex gap-1.5 mt-2.5">
                          <button
                            onClick={() => handleAction(h, "confirm")}
                            disabled={loading}
                            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg border text-[10.5px] font-medium transition disabled:opacity-50 ${
                              nightMode
                                ? "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            <PlusIcon className="w-3 h-3" />
                            Still there
                          </button>
                          <button
                            onClick={() => handleAction(h, "clear")}
                            disabled={loading}
                            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#0B6E7F]/12 hover:bg-[#0B6E7F] text-[#0B6E7F] hover:text-white border border-[#0B6E7F]/25 text-[10.5px] font-semibold transition disabled:opacity-50"
                          >
                            <CheckIcon className="w-3 h-3" />
                            {feedFilter === "crew" ? "Dispatch Salt" : "Cleared"}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <button
              onClick={() => setInspectorOpen(true)}
              className={`px-3.5 py-2.5 border-t text-[10px] font-mono flex items-center justify-between transition ${
                nightMode
                  ? "border-slate-700/75 bg-slate-900/50 text-slate-400 hover:text-cyan-300"
                  : "border-slate-200/80 bg-slate-50/90 text-slate-500 hover:text-[#0B6E7F]"
              }`}
            >
              <span>DynamoDB TTL · Lambda</span>
              <span className="font-semibold text-[#0B6E7F]">Inspect →</span>
            </button>
          </div>
        </aside>

        {/* FLOATING BOTTOM-CENTER REPORT DRAWER OR WALK ASSISTANT */}
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-none">
          {selectedCell && (
            <div className="pointer-events-auto w-[min(92vw,440px)]">
              <ReportDrawer
                cell={selectedCell}
                hazardType={hazardType}
                onChangeType={setHazardType}
                label={hazardLabel}
                onChangeLabel={setHazardLabel}
                onSubmit={reportHazard}
                onClose={() => setSelectedCell(null)}
                loading={loading}
                nightMode={nightMode}
              />
            </div>
          )}

          {!selectedCell && !inspectorOpen && !insightsOpen && (
            <div className="pointer-events-auto">
              <WalkAssistantDock
                open={assistantOpen}
                onToggle={() => setAssistantOpen((v) => !v)}
                question={question}
                onChangeQuestion={setQuestion}
                onAsk={askAssistant}
                asking={asking}
                reply={assistantReply}
                nightMode={nightMode}
              />
            </div>
          )}
        </div>

        <AwsInspector
          open={inspectorOpen}
          onClose={() => setInspectorOpen(false)}
          hazards={hazards}
          traces={traces}
          radiusM={radiusM}
          originLatLon={gridToLatLon(PLACES[startIdx].coords[0], PLACES[startIdx].coords[1])}
          apiUrl={API_URL}
          storageMode={storageMode}
        />

        <InsightsModal
          open={insightsOpen}
          onClose={() => setInsightsOpen(false)}
          analytics={analytics}
          hazards={hazards}
          nightMode={nightMode}
          routeLabel={`${PLACES[startIdx].label} → ${PLACES[endIdx].label}`}
        />
      </div>
    </ErrorBoundary>
  );
}
