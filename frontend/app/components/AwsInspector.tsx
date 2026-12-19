"use client";

import { CloseIcon } from "./Icons";
import { formatDuration, type Hazard } from "./types";

export interface ApiTraceEntry {
  id: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  at: string;
}

interface AwsInspectorProps {
  open: boolean;
  onClose: () => void;
  hazards: Hazard[];
  traces: ApiTraceEntry[];
  radiusM: number | null;
  originLatLon: [number, number];
  apiUrl: string;
  storageMode: "dynamodb" | "local_memory" | null;
}

export function AwsInspector({
  open,
  onClose,
  hazards,
  traces,
  radiusM,
  originLatLon,
  apiUrl,
  storageMode,
}: AwsInspectorProps) {
  if (!open) return null;

  const isLocal = apiUrl.includes("localhost") || apiUrl.includes("127.0.0.1");
  const isDynamoLive = storageMode === "dynamodb";
  const sampleHazard = hazards[0];
  const openSearchQuery = {
    query: {
      bool: {
        filter: [
          { term: { cleared: false } },
          {
            geo_distance: {
              distance: `${radiusM ?? 1000}m`,
              location: { lat: originLatLon[0], lon: originLatLon[1] },
            },
          },
        ],
      },
    },
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141C24]/35 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FAF9F6] border-l border-[#D9D6CC] h-full flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-[#D9D6CC] flex items-center justify-between bg-white">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#52606D]">
              Build with AWS · Live Telemetry
            </div>
            <h2 className="text-sm font-semibold text-[#141C24]">Architecture &amp; Data Inspector</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close AWS inspector"
            className="p-1.5 rounded text-[#52606D] hover:bg-[#F2F0EA] hover:text-[#141C24] transition"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Honest live vs. local-simulated service status */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { name: "AWS Amplify", detail: "Next.js 16 Frontend", badge: isLocal ? "Local" : "Live", ok: !isLocal },
              {
                name: "API GW + Lambda",
                detail: isLocal ? "local_server.py wrapper" : "HTTP API · Py 3.12",
                badge: isLocal ? "Local" : "Live",
                ok: !isLocal,
              },
              {
                name: "DynamoDB + TTL",
                detail: isDynamoLive ? "FrostRouteHazards table" : "In-memory TTL sim",
                badge: isDynamoLive ? "Live" : "Simulated",
                ok: isDynamoLive,
              },
              {
                name: "OpenSearch Geo",
                detail: radiusM ? `Haversine (${radiusM}m)` : "Haversine in Lambda",
                badge: "Preview",
                ok: false,
              },
            ].map((svc) => (
              <div key={svc.name} className="p-2.5 rounded border border-[#D9D6CC] bg-white space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <div className="font-semibold text-[#141C24] text-[11px] truncate">{svc.name}</div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-semibold uppercase ${
                      svc.ok
                        ? "bg-[#E8F2F2] text-[#0F5E6B]"
                        : "bg-[#FAF2E6] text-[#8A5006]"
                    }`}
                  >
                    {svc.badge}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-[#52606D]">{svc.detail}</div>
              </div>
            ))}
          </div>

          {/* Live API Gateway / Lambda trace */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[#52606D]">
                Recent Lambda Invocations
              </span>
              <span className="text-[10px] font-mono text-[#7B8794]">{traces.length} logged</span>
            </div>
            <div className="rounded border border-[#D9D6CC] bg-white divide-y divide-[#ECE9E1] max-h-40 overflow-y-auto font-mono text-[10px]">
              {traces.length === 0 ? (
                <div className="p-2.5 text-[#7B8794]">Waiting for requests…</div>
              ) : (
                traces.map((t) => (
                  <div key={t.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1 rounded text-[9px] font-bold ${
                          t.method === "POST"
                            ? "bg-[#E4F1F3] text-[#0F5E6B]"
                            : "bg-[#F2F0EA] text-[#52606D]"
                        }`}
                      >
                        {t.method}
                      </span>
                      <span className="truncate text-[#141C24]">{t.path}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[#52606D]">
                      <span className={t.status >= 400 ? "text-[#C2412D]" : "text-[#0F5E6B]"}>
                        {t.status}
                      </span>
                      <span>{t.ms}ms</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* DynamoDB TTL snapshot */}
          <section className="space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[#52606D] block">
              DynamoDB Table: FrostRouteHazards
            </span>
            <div className="rounded border border-[#D9D6CC] bg-white overflow-hidden">
              <table className="w-full font-mono text-[10px]">
                <thead className="bg-[#F2F0EA] text-[#52606D] border-b border-[#D9D6CC]">
                  <tr>
                    <th className="text-left px-2 py-1.5 font-medium">id</th>
                    <th className="text-left px-2 py-1.5 font-medium">type</th>
                    <th className="text-right px-2 py-1.5 font-medium">conf</th>
                    <th className="text-right px-2 py-1.5 font-medium">ttl</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E1]">
                  {hazards.slice(0, 6).map((h) => (
                    <tr key={h.id} className={h.cleared ? "opacity-45" : ""}>
                      <td className="px-2 py-1 text-[#141C24]">{h.id}</td>
                      <td className="px-2 py-1 text-[#52606D]">{h.type}</td>
                      <td className="px-2 py-1 text-right text-[#0F5E6B] font-semibold">
                        {h.cleared ? "0.00" : h.confidence.toFixed(2)}
                      </td>
                      <td className="px-2 py-1 text-right text-[#7B8794]">
                        {h.cleared ? "cleared" : formatDuration(h.ttlRemainingSec)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sampleHazard && (
              <pre className="p-2.5 rounded border border-[#D9D6CC] bg-[#141C24] text-[#E4F1F3] font-mono text-[9.5px] overflow-x-auto leading-relaxed">
                {JSON.stringify(
                  {
                    id: sampleHazard.id,
                    type: sampleHazard.type,
                    geo: { lat: sampleHazard.lat, lon: sampleHazard.lon },
                    confirmations: sampleHazard.confirmations,
                    confidence: sampleHazard.confidence,
                    ttlRemainingSec: sampleHazard.ttlRemainingSec,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </section>

          {/* OpenSearch Geo-Distance Query (clearly labeled as preview schema) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[#52606D]">
                OpenSearch Query Preview
              </span>
              <span className="text-[9.5px] font-mono text-[#8A5006]">
                Executed via Haversine locally
              </span>
            </div>
            <pre className="p-2.5 rounded border border-[#D9D6CC] bg-[#141C24] text-[#D6E3D7] font-mono text-[9.5px] overflow-x-auto leading-relaxed">
              {JSON.stringify(openSearchQuery, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
