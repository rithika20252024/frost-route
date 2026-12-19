"use client";

import { useCallback, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type HazardType = "black_ice" | "unshoveled" | "unlit" | "slush";

interface Hazard {
  id: string;
  type: HazardType;
  label: string;
  x: number;
  y: number;
  confirmations: number;
  cleared: boolean;
  confidence: number;
  updatedAt: number;
}

interface RouteInfo {
  path: [number, number][];
  steps: number;
  hazardsEncountered: number;
  safetyScore: number;
}

const HAZARD_META: Record<HazardType, { label: string; icon: string; badge: string; dot: string }> = {
  black_ice: {
    label: "Black Ice",
    icon: "🧊",
    badge: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
  },
  unshoveled: {
    label: "Snowy Sidewalk",
    icon: "❄️",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  unlit: {
    label: "Dark Street",
    icon: "🌑",
    badge: "bg-purple-50 text-purple-700 border-purple-200",
    dot: "bg-purple-500",
  },
  slush: {
    label: "Slushy Crossing",
    icon: "💧",
    badge: "bg-teal-50 text-teal-700 border-teal-200",
    dot: "bg-teal-500",
  },
};

const LANDMARKS: Record<string, string> = {
  "0,0": "Holiday Market",
  "4,4": "Central Station",
  "0,4": "Winter Park",
  "4,0": "Oakridge Clinic",
  "2,2": "Town Square",
};

const PLACES: { label: string; coords: [number, number] }[] = [
  { label: "Holiday Market", coords: [0, 0] },
  { label: "Winter Park", coords: [0, 4] },
  { label: "Oakridge Clinic", coords: [4, 0] },
  { label: "Town Square", coords: [2, 2] },
  { label: "Central Station", coords: [4, 4] },
];

const STREETS_X = ["1st Ave", "2nd Ave", "Oak St", "Elm St", "Parkside"];
const STREETS_Y = ["North", "Pine", "Maple", "Cedar", "South"];

const getPlaceName = (x: number, y: number) =>
  LANDMARKS[`${x},${y}`] || `${STREETS_Y[y]} & ${STREETS_X[x]}`;

export default function Home() {
  const [hazards, setHazards] = useState<Hazard[]>([]);
  const [fastest, setFastest] = useState<RouteInfo | null>(null);
  const [safest, setSafest] = useState<RouteInfo | null>(null);
  const [startIdx, setStartIdx] = useState(0);
  const [endIdx, setEndIdx] = useState(4);
  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null);
  const [hazardType, setHazardType] = useState<HazardType>("black_ice");
  const [hazardLabel, setHazardLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [assistantReply, setAssistantReply] = useState<{ answer: string; poweredBy: string } | null>(null);
  const [asking, setAsking] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const start = PLACES[startIdx].coords;
      const end = PLACES[endIdx].coords;
      const [hRes, rRes] = await Promise.all([
        fetch(`${API_URL}/hazards`),
        fetch(`${API_URL}/route`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ start, end }),
        }),
      ]);
      const hData = await hRes.json();
      const rData = await rRes.json();
      setHazards(hData.hazards || []);
      setFastest(rData.fastest || null);
      setSafest(rData.safest || null);
    } catch (err) {
      console.error("Failed to fetch FrostRoute data:", err);
    }
  }, [startIdx, endIdx]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const reportHazard = async () => {
    if (!selectedCell) return;
    setLoading(true);
    try {
      const place = getPlaceName(selectedCell[0], selectedCell[1]);
      await fetch(`${API_URL}/hazards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: hazardType,
          label: hazardLabel || `${HAZARD_META[hazardType].label} near ${place}`,
          x: selectedCell[0],
          y: selectedCell[1],
        }),
      });
      setHazardLabel("");
      setSelectedCell(null);
      await fetchAll();
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (id: string, action: "confirm" | "clear") => {
    setLoading(true);
    try {
      await fetch(`${API_URL}/hazards/${id}/${action}`, { method: "POST" });
      await fetchAll();
    } finally {
      setLoading(false);
    }
  };

  const askAssistant = async (qOverride?: string) => {
    const q = (qOverride ?? question).trim();
    if (!q) return;
    setAsking(true);
    try {
      const res = await fetch(`${API_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          start: PLACES[startIdx].coords,
          end: PLACES[endIdx].coords,
        }),
      });
      const data = await res.json();
      setAssistantReply(data);
    } finally {
      setAsking(false);
    }
  };

  const isOnPath = (path: [number, number][] | undefined, x: number, y: number) =>
    path?.some(([px, py]) => px === x && py === y) ?? false;

  const activeCount = hazards.filter((h) => !h.cleared && h.confidence > 0.05).length;

  return (
    <main className="min-h-screen bg-[#F8F7F4] text-slate-900">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center text-xl shadow-sm">
              ❄️
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">FrostRoute</h1>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  Live Safe Walk
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Avoid black ice, snowy sidewalks, and dark streets this winter.
              </p>
            </div>
          </div>

          {/* Simple Start -> Destination Picker */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
            <span className="text-xs font-medium text-slate-500 pl-2">From:</span>
            <select
              value={startIdx}
              onChange={(e) => setStartIdx(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {PLACES.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="text-xs font-medium text-slate-400">→ To:</span>
            <select
              value={endIdx}
              onChange={(e) => setEndIdx(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {PLACES.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto p-6 space-y-6">
        {/* 3 Clear Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-sky-200 p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-700">
              Recommended Safe Walk
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-bold text-slate-900">
                {safest ? `${safest.safetyScore}% Safe` : "—"}
              </span>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-sky-50 text-sky-700">
                {safest ? `${safest.steps} blocks` : ""}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {safest?.hazardsEncountered === 0
                ? "Clear path — avoids all reported winter hazards."
                : `Avoids major ice; ${safest?.hazardsEncountered ?? 0} minor caution(s).`}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Usual Fastest Route
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-bold text-rose-600">
                {fastest ? `${fastest.safetyScore}% Safe` : "—"}
              </span>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                {fastest ? `${fastest.hazardsEncountered} hazard(s)` : ""}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Shortest distance, but may cross slippery or unlit blocks.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Community Alerts
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-3xl font-bold text-slate-900">{activeCount} Active</span>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                Auto-fades in 90m
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Tap any block on the map below to warn neighbors.
            </p>
          </div>
        </div>

        {/* Ask Winter Walk Assistant (Strands Agents) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">Ask Winter Walk Assistant</h2>
              <p className="text-xs text-slate-500">
                Ask in plain English — powered by Strands Agents
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Is it safe with a stroller?",
                "Where is the black ice?",
              ].map((sample) => (
                <button
                  key={sample}
                  onClick={() => {
                    setQuestion(sample);
                    askAssistant(sample);
                  }}
                  className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 transition"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && askAssistant()}
              placeholder="e.g. Is it safe to walk to Central Station right now?"
              className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              onClick={() => askAssistant()}
              disabled={asking}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition disabled:opacity-50"
            >
              {asking ? "Checking..." : "Ask"}
            </button>
          </div>

          {assistantReply && (
            <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-sm text-slate-800">
              <p>{assistantReply.answer}</p>
              <div className="text-[11px] text-sky-700 font-medium mt-1">
                {assistantReply.poweredBy}
              </div>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive Neighborhood Map */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-semibold text-slate-900">Neighborhood Walk Map</h2>
                <p className="text-xs text-slate-500">Tap any block to report ice, snow, or a dark street</p>
              </div>
              <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-sky-500 inline-block" /> Safe Walk
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-full bg-rose-400 inline-block" /> Fastest
                </span>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2.5">
              {Array.from({ length: 5 }).map((_, y) =>
                Array.from({ length: 5 }).map((__, x) => {
                  const activeHazards = hazards.filter((h) => h.x === x && h.y === y && h.confidence > 0.05);
                  const onSafe = isOnPath(safest?.path, x, y);
                  const onFast = isOnPath(fastest?.path, x, y);
                  const isSelected = selectedCell?.[0] === x && selectedCell?.[1] === y;
                  const landmark = LANDMARKS[`${x},${y}`];

                  return (
                    <button
                      key={`${x}-${y}`}
                      onClick={() => setSelectedCell([x, y])}
                      className={`relative h-20 rounded-xl border p-2 text-left transition-all flex flex-col justify-between ${
                        isSelected
                          ? "border-slate-900 bg-slate-50 ring-2 ring-sky-500"
                          : onSafe
                          ? "border-sky-400 bg-sky-50/70"
                          : onFast
                          ? "border-rose-300 bg-rose-50/50"
                          : "border-slate-200 bg-slate-50/40 hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-[10px] font-medium text-slate-400 truncate">
                          {STREETS_X[x]}
                        </span>
                        <div className="flex gap-1">
                          {onSafe && <span className="w-2.5 h-2.5 rounded-full bg-sky-500" title="Safe Walk" />}
                          {onFast && <span className="w-2.5 h-2.5 rounded-full bg-rose-400" title="Fastest" />}
                        </div>
                      </div>

                      {landmark && (
                        <span className="text-[11px] font-semibold text-slate-800 leading-tight">{landmark}</span>
                      )}

                      {activeHazards.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {activeHazards.map((h) => (
                            <span
                              key={h.id}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white ${HAZARD_META[h.type].dot}`}
                            >
                              {HAZARD_META[h.type].icon} {Math.round(h.confidence * 100)}%
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {selectedCell && (
              <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-800">
                    Report a hazard at {getPlaceName(selectedCell[0], selectedCell[1])}
                  </span>
                  <button
                    onClick={() => setSelectedCell(null)}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(HAZARD_META) as HazardType[]).map((type) => (
                    <button
                      key={type}
                      onClick={() => setHazardType(type)}
                      className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                        hazardType === type
                          ? "border-sky-600 bg-sky-50 text-sky-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span>{HAZARD_META[type].icon}</span>
                      <span>{HAZARD_META[type].label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={hazardLabel}
                    onChange={(e) => setHazardLabel(e.target.value)}
                    placeholder="Optional note (e.g. Slippery near crosswalk)"
                    className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    onClick={reportHazard}
                    disabled={loading}
                    className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm transition disabled:opacity-50"
                  >
                    Post Alert
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Live Community Updates */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col">
            <h2 className="font-semibold text-slate-900">Live Community Updates</h2>
            <p className="text-xs text-slate-500 mb-4">
              Older reports fade automatically unless neighbors confirm them.
            </p>

            <div className="space-y-3 overflow-y-auto max-h-[460px] pr-1">
              {hazards.map((h) => (
                <div
                  key={h.id}
                  className={`p-3.5 rounded-xl border ${
                    h.cleared ? "border-slate-100 bg-slate-50/50 opacity-60" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${HAZARD_META[h.type].badge}`}
                      >
                        {HAZARD_META[h.type].icon} {HAZARD_META[h.type].label}
                      </span>
                      <div className="font-medium text-sm text-slate-900 mt-1.5">{h.label}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {getPlaceName(h.x, h.y)} • {h.confirmations} neighbor{h.confirmations === 1 ? "" : "s"} confirmed
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-sky-700">{Math.round(h.confidence * 100)}%</div>
                      <div className="text-[10px] text-slate-400">certainty</div>
                    </div>
                  </div>

                  {!h.cleared && (
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={() => handleAction(h.id, "confirm")}
                        disabled={loading}
                        className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition"
                      >
                        👍 Still There
                      </button>
                      <button
                        onClick={() => handleAction(h.id, "clear")}
                        disabled={loading}
                        className="flex-1 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-medium text-emerald-700 transition"
                      >
                        ✅ It&apos;s Cleared
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
