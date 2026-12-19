"use client";

import { CloseIcon, HazardGlyph } from "./Icons";
import { HAZARD_META, getPlaceName, type HazardType } from "./types";

interface ReportDrawerProps {
  cell: [number, number];
  hazardType: HazardType;
  onChangeType: (t: HazardType) => void;
  label: string;
  onChangeLabel: (v: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  loading: boolean;
  nightMode?: boolean;
}

export function ReportDrawer({
  cell,
  hazardType,
  onChangeType,
  label,
  onChangeLabel,
  onSubmit,
  onClose,
  loading,
  nightMode = false,
}: ReportDrawerProps) {
  const place = getPlaceName(cell[0], cell[1]);

  return (
    <div
      className={`animate-panel-rise rounded-2xl border p-4 shadow-xl backdrop-blur-xl transition-colors ${
        nightMode
          ? "bg-[#0F172A]/92 border-slate-700/80 text-slate-100"
          : "bg-white/95 border-slate-200/90 text-slate-900"
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-mono uppercase tracking-wider ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
              Report Hazard
            </span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${nightMode ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-600"}`}>
              {cell[0]},{cell[1]}
            </span>
          </div>
          <h3 className="text-sm font-semibold mt-0.5">{place}</h3>
        </div>
        <button
          onClick={onClose}
          aria-label="Close report panel"
          className={`p-1 rounded-lg transition ${nightMode ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"}`}
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5 mb-3">
        {(Object.keys(HAZARD_META) as HazardType[]).map((type) => {
          const meta = HAZARD_META[type];
          const active = hazardType === type;
          return (
            <button
              key={type}
              onClick={() => onChangeType(type)}
              className={`flex flex-col items-center gap-1 py-2 px-1.5 rounded-xl border text-[10.5px] font-medium transition ${
                active
                  ? "text-white border-transparent shadow-sm"
                  : nightMode
                  ? "bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
              style={active ? { backgroundColor: meta.color } : undefined}
            >
              <HazardGlyph type={type} className="w-4 h-4" />
              <span>{meta.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={label}
          onChange={(e) => onChangeLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSubmit()}
          placeholder="Optional note (e.g. Slippery curb ramp)"
          className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-[#0B6E7F]/40 ${
            nightMode
              ? "bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500"
              : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
          }`}
        />
        <button
          onClick={onSubmit}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#0B6E7F] hover:bg-[#095967] text-white text-xs font-semibold transition disabled:opacity-50 shrink-0 shadow-sm"
        >
          {loading ? "Posting…" : "Post"}
        </button>
      </div>
    </div>
  );
}
