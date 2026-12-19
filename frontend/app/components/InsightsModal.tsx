"use client";

import { CloseIcon } from "./Icons";
import { HAZARD_META, WALK_PROFILES, type Hazard, type HazardType, type WalkProfile } from "./types";

export interface AnalyticsData {
  activeCount: number;
  clearedCount: number;
  averageConfidence: number;
  byType: Record<HazardType, number>;
  byTier: { P1: number; P2: number; P3: number };
  fastest: { safetyScore: number; estimatedMinutes: number; hazardsEncountered: number };
  profiles: Record<
    WalkProfile,
    { safetyScore: number; estimatedMinutes: number; lightingPct: number; clearSurfacePct: number; hazardsEncountered: number }
  >;
}

interface InsightsModalProps {
  open: boolean;
  onClose: () => void;
  analytics: AnalyticsData | null;
  hazards: Hazard[];
  nightMode?: boolean;
  routeLabel: string;
}

export function InsightsModal({
  open,
  onClose,
  analytics,
  hazards,
  nightMode = false,
  routeLabel,
}: InsightsModalProps) {
  if (!open) return null;

  const exportCsv = () => {
    const header = ["id", "type", "place", "label", "confidence", "confirmations", "priorityTier", "priorityScore", "cleared", "lat", "lon"];
    const rows = hazards.map((h) => [
      h.id,
      h.type,
      `"${(h.place || "").replace(/"/g, '""')}"`,
      `"${(h.label || "").replace(/"/g, '""')}"`,
      h.confidence,
      h.confirmations,
      h.priorityTier || "",
      h.priorityScore ?? "",
      h.cleared,
      h.lat ?? "",
      h.lon ?? "",
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "frostroute-field-reports.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-panel-rise w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden ${
          nightMode
            ? "bg-[#0F172A] border-slate-700 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-4 ${
            nightMode ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#0B6E7F] font-semibold">
              Municipal &amp; Corridor Analytics
            </div>
            <h2 className="text-base font-bold mt-0.5">{routeLabel}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exportCsv}
              className="px-3 py-1.5 rounded-lg bg-[#0B6E7F] hover:bg-[#095967] text-white text-xs font-semibold transition"
            >
              Export 311 CSV
            </button>
            <button
              onClick={onClose}
              aria-label="Close insights"
              className={`p-1.5 rounded-lg transition ${
                nightMode ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!analytics ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading corridor analytics…</div>
        ) : (
          <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
            {/* Top summary strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Active Alerts", val: String(analytics.activeCount) },
                { label: "Avg Confidence", val: `${Math.round(analytics.averageConfidence * 100)}%` },
                { label: "P1 Critical", val: String(analytics.byTier.P1) },
                { label: "Cleared Today", val: String(analytics.clearedCount) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className={`rounded-xl border p-3 ${
                    nightMode ? "bg-slate-900/70 border-slate-800" : "bg-slate-50 border-slate-200/80"
                  }`}
                >
                  <div className={`text-[10px] font-mono uppercase ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
                    {stat.label}
                  </div>
                  <div className="text-2xl font-bold font-mono mt-1">{stat.val}</div>
                </div>
              ))}
            </div>

            {/* All-Profile Comparison Matrix */}
            <div className="space-y-2.5">
              <div className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
                Safety Score Comparison Across All Mobility Profiles
              </div>
              <div className="space-y-2.5">
                {[
                  {
                    label: "Usual Fastest",
                    score: analytics.fastest.safetyScore,
                    meta: `${analytics.fastest.estimatedMinutes}m · ${analytics.fastest.hazardsEncountered} alert(s)`,
                    color: "#D14334",
                  },
                  ...WALK_PROFILES.map((p) => {
                    const m = analytics.profiles[p.id];
                    return {
                      label: p.label,
                      score: m.safetyScore,
                      meta: `${m.estimatedMinutes}m · ${m.lightingPct}% lit · ${m.clearSurfacePct}% clear`,
                      color: "#0B6E7F",
                    };
                  }),
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">{row.label}</span>
                      <span className={`font-mono text-[11px] ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
                        {row.meta} · <strong className={nightMode ? "text-white" : "text-slate-900"}>{row.score}%</strong>
                      </span>
                    </div>
                    <div className={`h-2 rounded-full overflow-hidden ${nightMode ? "bg-slate-800" : "bg-slate-100"}`}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${row.score}%`, backgroundColor: row.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Hazard breakdown by type */}
            <div className="space-y-2">
              <div className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
                Active Reports by Hazard Type
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(HAZARD_META) as HazardType[]).map((type) => (
                  <div
                    key={type}
                    className={`rounded-xl border p-2.5 flex items-center justify-between ${
                      nightMode ? "bg-slate-900/60 border-slate-800" : "bg-slate-50 border-slate-200/80"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-medium">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: HAZARD_META[type].color }} />
                      {HAZARD_META[type].shortLabel}
                    </span>
                    <span className="font-mono text-sm font-bold">{analytics.byType[type] ?? 0}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
