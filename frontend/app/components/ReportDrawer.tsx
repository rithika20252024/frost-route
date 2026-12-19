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
}: ReportDrawerProps) {
  const place = getPlaceName(cell[0], cell[1]);

  return (
    <div className="border-t border-[#D9D6CC] bg-[#FAF9F6] px-4 py-3.5">
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#52606D]">
              New Field Report
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#EAE7DF] text-[#52606D]">
              {cell[0]},{cell[1]}
            </span>
          </div>
          <h3 className="text-sm font-semibold text-[#141C24] mt-0.5">{place}</h3>
        </div>
        <button
          onClick={onClose}
          aria-label="Close report panel"
          className="p-1 rounded text-[#52606D] hover:text-[#141C24] hover:bg-[#EAE7DF] transition"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-2.5">
        {(Object.keys(HAZARD_META) as HazardType[]).map((type) => {
          const meta = HAZARD_META[type];
          const active = hazardType === type;
          return (
            <button
              key={type}
              onClick={() => onChangeType(type)}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded border text-xs font-medium transition ${
                active
                  ? `${meta.bgClass} ${meta.borderClass} ${meta.textClass} ring-1 ring-inset ring-current/25`
                  : "bg-white border-[#D9D6CC] text-[#52606D] hover:border-[#C2BEB2] hover:text-[#141C24]"
              }`}
            >
              <HazardGlyph type={type} className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{meta.shortLabel}</span>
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
          placeholder={`Optional note (e.g. "Slick patch by crosswalk")`}
          className="flex-1 min-w-0 px-3 py-2 rounded border border-[#D9D6CC] bg-white text-xs text-[#141C24] placeholder:text-[#7B8794] focus:outline-none focus:border-[#0F5E6B] focus:ring-1 focus:ring-[#0F5E6B]"
        />
        <button
          onClick={onSubmit}
          disabled={loading}
          className="px-4 py-2 rounded bg-[#141C24] hover:bg-[#0F5E6B] text-white text-xs font-semibold transition disabled:opacity-50 shrink-0"
        >
          {loading ? "Posting…" : "Post Alert"}
        </button>
      </div>
    </div>
  );
}
