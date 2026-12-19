"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AwsInspector, type ApiTraceEntry } from "./components/AwsInspector";
import { DecayCurve } from "./components/DecayCurve";
import { ErrorBoundary } from "./components/ErrorBoundary";
import {
  AlertTriangleIcon,
  CheckIcon,
  ClockIcon,
  HazardGlyph,
  LampIcon,
  LayersIcon,
  PlusIcon,
  RadarIcon,
  RefreshIcon,
  ShareIcon,
  SnowflakeBrandIcon,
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
  type Hazard,
  type HazardType,
  type RouteComparison,
  type RouteInfo,
  type WalkProfile,
} from "./components/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type FeedFilter = "active" | "cleared" | "all";
type ScenarioId = "market_rush" | "black_ice_storm" | "after_dark_outage" | "all_cleared";

const SCENARIOS: { id: ScenarioId; label: string }[] = [
  { id: "market_rush", label: "Market Rush" },
  { id: "black_ice_storm", label: "Ice Storm" },
  { id: "after_dark_outage", label: "Lights Out" },
  { id: "all_cleared", label: "All Cleared" },
];

const RADIUS_OPTIONS: (number | null)[] = [null, 360, 600, 900];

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

  const [startIdx, setStartIdx] = useState(0);
  const [endIdx, setEndIdx] = useState(4);
  const [profile, setProfile] = useState<WalkProfile>("standard");
  const [offsetSec, setOffsetSec] = useState(0);
  const [radiusM, setRadiusM] = useState<number | null>(null);
  const [scenario, setScenario] = useState<ScenarioId>("market_rush");

  const [showFastest, setShowFastest] = useState(true);
  const [showSafest, setShowSafest] = useState(true);
  const [showDirections, setShowDirections] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [traces, setTraces] = useState<ApiTraceEntry[]>([]);

  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null);
  const [hazardType, setHazardType] = useState<HazardType>("black_ice");
  const [hazardLabel, setHazardLabel] = useState("");
  const [hoveredHazardId, setHoveredHazardId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("active");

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
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
          ? `Marked "${h.place || getPlaceName(h.x, h.y)}" as cleared — rerouting`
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
      await fetchAll();
      const label = SCENARIOS.find((s) => s.id === next)?.label ?? next;
      showToast(`Loaded "${label}" scenario`);
    } catch {
      showToast("Could not switch scenario");
    } finally {
      setLoading(false);
    }
  };

  const resetDemo = async () => {
    await loadScenario("market_rush");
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
      showToast("Copied accessible route summary to clipboard");
    } catch {
      showToast("Clipboard unavailable in this browser");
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
        answer: "Unable to reach the FrostRoute API right now. Start the local server with python backend/src/local_server.py.",
        poweredBy: "Offline",
      });
    } finally {
      setAsking(false);
    }
  };

  const activeHazards = hazards.filter((h) => !h.cleared && h.confidence > 0.05);
  const clearedHazards = hazards.filter((h) => h.cleared || h.confidence <= 0.05);
  const visibleHazards =
    feedFilter === "active" ? activeHazards : feedFilter === "cleared" ? clearedHazards : hazards;

  const samePlace = startIdx === endIdx;

  const setStartSafe = (idx: number) => {
    setStartIdx(idx);
    if (idx === endIdx) {
      setEndIdx(idx === 4 ? 0 : 4);
    }
  };

  const setEndSafe = (idx: number) => {
    setEndIdx(idx);
    if (idx === startIdx) {
      setStartIdx(idx === 0 ? 4 : 0);
    }
  };

  const extraSteps =
    safest && fastest ? Math.max(0, safest.steps - fastest.steps) : 0;

  return (
    <ErrorBoundary>
    <div className="min-h-screen flex flex-col bg-[#F2F0EA] text-[#141C24]">
      {/* Top Utility Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#D9D6CC] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-[#141C24] text-[#FAF9F6] flex items-center justify-center shrink-0">
            <SnowflakeBrandIcon className="w-4.5 h-4.5" />
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <h1 className="text-[15px] font-semibold tracking-tight text-[#141C24]">FrostRoute</h1>
            <span className="hidden sm:inline text-xs text-[#7B8794] truncate">
              Winter Walk &amp; Accessibility Navigator
            </span>
          </div>
        </div>

        {/* Layer toggles + API status + Reset */}
        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-1 p-0.5 rounded border border-[#D9D6CC] bg-[#F2F0EA]">
            <button
              onClick={() => setShowSafest((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[11px] font-medium transition ${
                showSafest
                  ? "bg-white text-[#0F5E6B] shadow-[0_1px_1px_rgba(0,0,0,0.05)]"
                  : "text-[#7B8794] hover:text-[#141C24]"
              }`}
            >
              <span className="w-3 h-0.5 bg-[#0F5E6B] inline-block rounded-full" />
              Safe Walk
            </button>
            <button
              onClick={() => setShowFastest((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[11px] font-medium transition ${
                showFastest
                  ? "bg-white text-[#C2412D] shadow-[0_1px_1px_rgba(0,0,0,0.05)]"
                  : "text-[#7B8794] hover:text-[#141C24]"
              }`}
            >
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#C2412D] inline-block" />
              Fastest
            </button>
          </div>

          {/* Instant 3-minute Demo Scenario selector */}
          <select
            value={scenario}
            onChange={(e) => loadScenario(e.target.value as ScenarioId)}
            disabled={loading}
            aria-label="Load demo scenario"
            className="hidden sm:block px-2 py-1.5 rounded border border-[#D9D6CC] bg-white text-[11px] font-medium text-[#141C24] hover:border-[#0F5E6B] focus:outline-none focus:border-[#0F5E6B] cursor-pointer"
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                Demo: {s.label}
              </option>
            ))}
          </select>

          <button
            onClick={() => setInspectorOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#D9D6CC] bg-white hover:border-[#0F5E6B] text-[11px] font-medium text-[#141C24] transition"
          >
            <LayersIcon className="w-3.5 h-3.5 text-[#0F5E6B]" />
            <span className="hidden sm:inline">AWS Stack</span>
          </button>

          <button
            onClick={resetDemo}
            disabled={loading}
            title="Restore initial demo hazards"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#D9D6CC] bg-white hover:border-[#141C24] text-[11px] font-medium text-[#52606D] hover:text-[#141C24] transition disabled:opacity-50"
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-mono ${
              apiOnline === true
                ? "border-[#B8D5D5] bg-[#E8F2F2] text-[#0F5E6B]"
                : apiOnline === false
                ? "border-[#E3C1BA] bg-[#F9EBE8] text-[#C2412D]"
                : "border-[#D9D6CC] bg-white text-[#7B8794]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                apiOnline === true
                  ? "bg-[#0F5E6B]"
                  : apiOnline === false
                  ? "bg-[#C2412D]"
                  : "bg-[#9AA3AC]"
              }`}
            />
            <span className="hidden sm:inline">
              {apiOnline === true ? "Live API" : apiOnline === false ? "Offline" : "Connecting"}
            </span>
          </div>
        </div>
      </header>

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded bg-[#141C24] text-[#FAF9F6] text-xs font-medium shadow-md"
        >
          {toast}
        </div>
      )}

      {/* Compact mobile scenario & layer bar so 360px/390px users keep full parity */}
      <div className="md:hidden bg-[#FAF9F6] border-b border-[#D9D6CC] px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto">
        <select
          value={scenario}
          onChange={(e) => loadScenario(e.target.value as ScenarioId)}
          disabled={loading}
          aria-label="Load demo scenario"
          className="px-2 py-1 rounded border border-[#D9D6CC] bg-white text-[11px] font-medium text-[#141C24] shrink-0"
        >
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              Demo: {s.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-0.5 rounded border border-[#D9D6CC] bg-[#F2F0EA] shrink-0">
          <button
            onClick={() => setShowSafest((v) => !v)}
            aria-pressed={showSafest}
            className={`px-2 py-1 rounded-sm text-[10.5px] font-medium ${
              showSafest ? "bg-white text-[#0F5E6B]" : "text-[#7B8794]"
            }`}
          >
            Safe
          </button>
          <button
            onClick={() => setShowFastest((v) => !v)}
            aria-pressed={showFastest}
            className={`px-2 py-1 rounded-sm text-[10.5px] font-medium ${
              showFastest ? "bg-white text-[#C2412D]" : "text-[#7B8794]"
            }`}
          >
            Fastest
          </button>
        </div>
      </div>

      {/* Offline API notice */}
      {apiOnline === false && (
        <div className="bg-[#F9EBE8] border-b border-[#E3C1BA] px-4 py-2 text-xs text-[#8C2B1D] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangleIcon className="w-4 h-4 shrink-0" />
            <span>
              Backend API unreachable at <code className="font-mono">{API_URL}</code>. Start locally with{" "}
              <code className="font-mono bg-white/70 px-1.5 py-0.5 rounded">
                python backend/src/local_server.py
              </code>
            </span>
          </div>
          <button onClick={fetchAll} className="underline font-medium hover:text-[#141C24]">
            Retry
          </button>
        </div>
      )}

      {/* Main 3-Pane Map-First Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)_330px] min-h-[calc(100vh-3.5rem)]">
        {/* LEFT RAIL: Trip Planner, Accessibility Profile, Route Comparison, Decay Scrubber */}
        <aside className="border-b lg:border-b-0 lg:border-r border-[#D9D6CC] bg-[#FAF9F6] flex flex-col divide-y divide-[#D9D6CC]">
          {/* Origin / Destination */}
          <section className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D]">
                Trip
              </span>
              <button
                onClick={swapPlaces}
                className="flex items-center gap-1 text-[11px] font-medium text-[#52606D] hover:text-[#0F5E6B] transition"
              >
                <SwapIcon className="w-3.5 h-3.5" />
                Swap
              </button>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#0F5E6B] text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                  A
                </span>
                <select
                  value={startIdx}
                  onChange={(e) => setStartSafe(Number(e.target.value))}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-[#D9D6CC] bg-white text-xs font-medium text-[#141C24] focus:outline-none focus:border-[#0F5E6B]"
                >
                  {PLACES.map((p, i) => (
                    <option key={p.label} value={i}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#141C24] text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                  B
                </span>
                <select
                  value={endIdx}
                  onChange={(e) => setEndSafe(Number(e.target.value))}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-[#D9D6CC] bg-white text-xs font-medium text-[#141C24] focus:outline-none focus:border-[#0F5E6B]"
                >
                  {PLACES.map((p, i) => (
                    <option key={p.label} value={i}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              {samePlace && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#FAF2E6] border border-[#E6CFA8] text-[10.5px] text-[#8A5006]">
                  <span>Origin and destination match</span>
                  <button
                    type="button"
                    onClick={() => setEndIdx(startIdx === 4 ? 0 : 4)}
                    className="font-semibold underline hover:text-[#141C24] shrink-0"
                  >
                    Fix route
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Accessibility Profile */}
          <section className="p-4 space-y-2">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D] block">
              Mobility Profile
            </span>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded border border-[#D9D6CC] bg-[#F2F0EA]">
              {WALK_PROFILES.map((p) => {
                const active = profile === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setProfile(p.id)}
                    className={`px-1.5 py-1.5 rounded-sm text-[11px] font-medium transition leading-tight ${
                      active
                        ? "bg-white text-[#141C24] shadow-[0_1px_2px_rgba(20,28,36,0.08)]"
                        : "text-[#52606D] hover:text-[#141C24]"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#7B8794]">
              {WALK_PROFILES.find((p) => p.id === profile)?.hint}
            </p>
          </section>

          {/* Route Comparison */}
          <section className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D]">
                Route Comparison
              </span>
              {offsetSec > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FAF2E6] text-[#A8640A] border border-[#E6CFA8]">
                  Preview {formatOffsetLabel(offsetSec)}
                </span>
              )}
            </div>

            {/* Safe Walk card */}
            <div className="p-3 rounded-md border border-[#0F5E6B]/40 bg-[#E4F1F3]/55 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F5E6B] truncate">
                  <WalkIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Safe Walk · {WALK_PROFILES.find((p) => p.id === profile)?.label}
                  </span>
                </span>
                <span className="font-mono text-sm font-bold text-[#0F5E6B] shrink-0">
                  {safest ? `${safest.safetyScore}%` : "—"}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono text-[#235454]">
                <span>{safest?.estimatedMinutes ?? "—"} min</span>
                <span>{safest?.steps ?? "—"} blk</span>
                <span className="flex items-center gap-0.5">
                  <LampIcon className="w-3 h-3" />
                  {safest?.lightingPct ?? 100}%
                </span>
              </div>

              {/* Micro accessibility quality bars */}
              {safest ? (
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  {[
                    { label: "Safety", val: safest.safetyScore },
                    { label: "Lit", val: safest.lightingPct ?? 100 },
                    { label: "Clear", val: safest.clearSurfacePct ?? 100 },
                  ].map((m) => (
                    <div key={m.label} className="space-y-0.5">
                      <div className="flex justify-between text-[9.5px] font-mono text-[#355A61]">
                        <span>{m.label}</span>
                        <span>{m.val}%</span>
                      </div>
                      <div className="h-1 rounded-full bg-[#0F5E6B]/15 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0F5E6B] transition-all duration-300"
                          style={{ width: `${m.val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="h-4 rounded bg-[#0F5E6B]/10 animate-pulse" />
              )}

              {/* Explainable detour chips — hover to highlight avoided node on map */}
              {comparison && comparison.avoidedHazards.length > 0 && (
                <div className="space-y-1 pt-0.5">
                  <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#355A61]">
                    Why this route? (+{comparison.safetyGainPts} pts)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {comparison.avoidedHazards.slice(0, 3).map((ah) => (
                      <button
                        key={ah.id}
                        type="button"
                        onMouseEnter={() => setHoveredHazardId(ah.id)}
                        onMouseLeave={() => setHoveredHazardId(null)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/90 border border-[#0F5E6B]/25 hover:border-[#0F5E6B] text-[10px] text-[#141C24] transition"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: HAZARD_META[ah.type].color }}
                        />
                        <span className="truncate max-w-[140px]">
                          Avoids {ah.place || HAZARD_META[ah.type].shortLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-[#355A61] leading-snug">
                {safest?.hazardsEncountered === 0
                  ? `Clear path (${extraSteps === 0 ? "no detour" : `+${extraSteps} blk detour`}).`
                  : `${safest?.hazardsEncountered ?? 0} caution block(s) remaining.`}
              </p>
              <div className="pt-1 flex items-center justify-between border-t border-[#0F5E6B]/15">
                <span className="text-[10px] font-mono text-[#355A61]">
                  {fastest && safest
                    ? `${Math.max(0, fastest.hazardsEncountered - safest.hazardsEncountered)} hazard(s) avoided`
                    : "Calculating…"}
                </span>
                <button
                  onClick={copySafeRoute}
                  disabled={!safest}
                  className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#0F5E6B] hover:underline disabled:opacity-40"
                >
                  <ShareIcon className="w-3 h-3" />
                  Copy route
                </button>
              </div>
            </div>

            {/* Fastest Route card */}
            <div className="p-3 rounded-md border border-[#D9D6CC] bg-white space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#C2412D]">
                  <span className="w-3 border-t-2 border-dashed border-[#C2412D] inline-block" />
                  Usual Fastest
                </span>
                <span className="font-mono text-sm font-bold text-[#C2412D]">
                  {fastest ? `${fastest.safetyScore}%` : "—"}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono text-[#52606D]">
                <span>{fastest?.estimatedMinutes ?? "—"} min</span>
                <span>{fastest?.steps ?? "—"} blk</span>
                <span className="text-[#C2412D] font-medium">
                  {fastest ? `${fastest.hazardsEncountered} hazard${fastest.hazardsEncountered === 1 ? "" : "s"}` : "—"}
                </span>
              </div>
            </div>

            {/* Turn-by-turn directions accordion */}
            {safest?.directions && safest.directions.length > 0 && (
              <div>
                <button
                  onClick={() => setShowDirections((v) => !v)}
                  className="w-full py-1.5 text-[11px] font-medium text-[#52606D] hover:text-[#141C24] flex items-center justify-between"
                >
                  <span>{showDirections ? "Hide step-by-step walk" : "Show step-by-step walk"}</span>
                  <span className="font-mono text-[10px]">{showDirections ? "−" : "+"}</span>
                </button>
                {showDirections && (
                  <ol className="mt-1.5 space-y-1.5 pl-4 border-l border-[#0F5E6B]/30 text-[11px] text-[#334155]">
                    {safest.directions.map((step, idx) => (
                      <li key={idx} className="leading-snug">
                        {step}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </section>

          {/* Time-Decay Simulation Scrubber + Live SVG Curve */}
          <section className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D] flex items-center gap-1">
                <ClockIcon className="w-3 h-3" />
                Time-Decay Preview
              </span>
              <span className="text-[11px] font-mono font-semibold text-[#141C24]">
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
              aria-label="Simulate hazard age decay forward in time"
              className="w-full accent-[#0F5E6B] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#7B8794]">
              <button onClick={() => setOffsetSec(0)} className="hover:text-[#141C24]">
                Now
              </button>
              <button onClick={() => setOffsetSec(3600)} className="hover:text-[#141C24]">
                +1h
              </button>
              <button onClick={() => setOffsetSec(5400)} className="hover:text-[#141C24]">
                +90m
              </button>
              <button onClick={() => setOffsetSec(10800)} className="hover:text-[#141C24]">
                +3h
              </button>
            </div>

            <DecayCurve hazards={hazards} offsetSec={offsetSec} />

            {/* OpenSearch Geo-Radius Filter */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D] flex items-center gap-1">
                  <RadarIcon className="w-3 h-3 text-[#0F5E6B]" />
                  Geo-Radius Filter
                </span>
                <span className="text-[10px] font-mono text-[#7B8794]">
                  {radiusM ? `${radiusM}m from A` : "All blocks"}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-0.5 rounded border border-[#D9D6CC] bg-[#F2F0EA]">
                {RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={String(opt)}
                    onClick={() => setRadiusM(opt)}
                    className={`py-1 rounded-sm text-[10px] font-mono transition ${
                      radiusM === opt
                        ? "bg-white text-[#0F5E6B] font-semibold shadow-[0_1px_1px_rgba(0,0,0,0.06)]"
                        : "text-[#52606D] hover:text-[#141C24]"
                    }`}
                  >
                    {opt === null ? "All" : `${opt}m`}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </aside>

        {/* CENTER: Hero Cartographic Map + Anchored Report Drawer + Assistant Dock */}
        <section className="flex flex-col min-h-[460px] lg:min-h-0 lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]">
          <div className="flex-1 min-h-0 flex flex-col">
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
            />
          </div>

          {selectedCell && (
            <ReportDrawer
              cell={selectedCell}
              hazardType={hazardType}
              onChangeType={setHazardType}
              label={hazardLabel}
              onChangeLabel={setHazardLabel}
              onSubmit={reportHazard}
              onClose={() => setSelectedCell(null)}
              loading={loading}
            />
          )}

          <WalkAssistantDock
            open={assistantOpen}
            onToggle={() => setAssistantOpen((v) => !v)}
            question={question}
            onChangeQuestion={setQuestion}
            onAsk={askAssistant}
            asking={asking}
            reply={assistantReply}
          />
        </section>

        {/* RIGHT RAIL: Field Reports Feed */}
        <aside className="border-t lg:border-t-0 lg:border-l border-[#D9D6CC] bg-[#FAF9F6] flex flex-col">
          <div className="px-4 py-3 border-b border-[#D9D6CC] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#52606D]">
                Field Reports
              </h2>
              <span className="text-[10px] font-mono text-[#7B8794]">
                {activeHazards.length} active · {clearedHazards.length} cleared
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-0.5 rounded border border-[#D9D6CC] bg-[#F2F0EA]">
              {(
                [
                  { id: "active", label: "Active" },
                  { id: "cleared", label: "Cleared" },
                  { id: "all", label: "All" },
                ] as { id: FeedFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFeedFilter(tab.id)}
                  className={`py-1 rounded-sm text-[11px] font-medium transition ${
                    feedFilter === tab.id
                      ? "bg-white text-[#141C24] shadow-[0_1px_1px_rgba(0,0,0,0.06)]"
                      : "text-[#52606D] hover:text-[#141C24]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E4E1D8] max-h-[560px] lg:max-h-[calc(100vh-9.5rem)]">
            {visibleHazards.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#7B8794]">
                No reports in this view. Click any intersection on the map to add one.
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
                    className={`px-4 py-3.5 transition ${
                      isInactive ? "opacity-60 bg-[#F2F0EA]/60" : "hover:bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
                          >
                            <HazardGlyph type={h.type} className="w-3 h-3" />
                            {meta.shortLabel}
                          </span>
                          <span className="text-[10px] font-mono text-[#7B8794]">
                            {formatAge(h.ageSeconds)}
                          </span>
                        </div>
                        <p className="text-[12.5px] font-medium text-[#141C24] leading-snug mt-1.5">
                          {h.label}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-[#52606D]">
                          <span className="truncate">{h.place || getPlaceName(h.x, h.y)}</span>
                          <span>·</span>
                          <span className="font-mono text-[10px] shrink-0">
                            {h.confirmations} conf
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono text-sm font-bold ${
                            isInactive ? "text-[#7B8794]" : "text-[#141C24]"
                          }`}
                        >
                          {h.cleared ? "0%" : `${pct}%`}
                        </div>
                        <div className="text-[9.5px] font-mono text-[#7B8794]">
                          {h.cleared ? "cleared" : `TTL ${formatDuration(h.ttlRemainingSec)}`}
                        </div>
                      </div>
                    </div>

                    {/* Thin confidence decay bar */}
                    <div className="mt-2.5 h-1 w-full rounded-full bg-[#E4E1D8] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${h.cleared ? 0 : pct}%`,
                          backgroundColor: meta.color,
                        }}
                      />
                    </div>

                    {!h.cleared && (
                      <div className="flex gap-1.5 mt-2.5">
                        <button
                          onClick={() => handleAction(h, "confirm")}
                          disabled={loading}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded border border-[#D9D6CC] bg-white hover:border-[#141C24] text-[11px] font-medium text-[#52606D] hover:text-[#141C24] transition disabled:opacity-50"
                        >
                          <PlusIcon className="w-3 h-3" />
                          Still there
                        </button>
                        <button
                          onClick={() => handleAction(h, "clear")}
                          disabled={loading}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded border border-[#B8D5D5] bg-[#E8F2F2] hover:bg-[#0F5E6B] hover:border-[#0F5E6B] text-[11px] font-medium text-[#0F5E6B] hover:text-white transition disabled:opacity-50"
                        >
                          <CheckIcon className="w-3 h-3" />
                          Cleared
                        </button>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Subtle AWS stack footer */}
          <button
            onClick={() => setInspectorOpen(true)}
            className="px-4 py-2.5 border-t border-[#D9D6CC] bg-[#F2F0EA] hover:bg-[#EAE7DF] text-[10px] font-mono text-[#52606D] flex items-center justify-between transition text-left"
          >
            <span>DynamoDB TTL · Lambda</span>
            <span className="text-[#0F5E6B] font-semibold">Inspect →</span>
          </button>
        </aside>
      </main>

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
    </div>
    </ErrorBoundary>
  );
}
