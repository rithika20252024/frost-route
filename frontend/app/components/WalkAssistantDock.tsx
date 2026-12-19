"use client";

import { CloseIcon, MessageIcon } from "./Icons";

interface WalkAssistantDockProps {
  open: boolean;
  onToggle: () => void;
  question: string;
  onChangeQuestion: (v: string) => void;
  onAsk: (override?: string) => void;
  asking: boolean;
  reply: { answer: string; poweredBy: string } | null;
  nightMode?: boolean;
}

const SAMPLE_PROMPTS = [
  "Is this safe with a stroller?",
  "Where is the black ice?",
  "How well lit is the safe path?",
  "How fast do old alerts fade?",
];

export function WalkAssistantDock({
  open,
  onToggle,
  question,
  onChangeQuestion,
  onAsk,
  asking,
  reply,
  nightMode = false,
}: WalkAssistantDockProps) {
  if (!open) {
    return (
      <button
        onClick={onToggle}
        className={`group flex items-center gap-2.5 pl-3.5 pr-4 py-2.5 rounded-full border shadow-lg backdrop-blur-xl text-xs font-semibold transition hover:scale-[1.02] active:scale-[0.98] ${
          nightMode
            ? "bg-[#0F172A]/90 border-slate-700/80 text-slate-100 hover:border-cyan-400/60"
            : "bg-white/95 border-slate-200/90 text-slate-900 hover:border-[#0B6E7F]/50"
        }`}
      >
        <span className="w-6 h-6 rounded-full bg-[#0B6E7F] text-white flex items-center justify-center">
          <MessageIcon className="w-3.5 h-3.5" />
        </span>
        <span>Ask Walk Assistant</span>
      </button>
    );
  }

  return (
    <div
      className={`animate-panel-rise w-[min(92vw,460px)] rounded-2xl border p-4 shadow-2xl backdrop-blur-xl space-y-3 ${
        nightMode
          ? "bg-[#0F172A]/94 border-slate-700/80 text-slate-100"
          : "bg-white/96 border-slate-200/90 text-slate-900"
      }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-[#0B6E7F] text-white flex items-center justify-center">
            <MessageIcon className="w-3.5 h-3.5" />
          </span>
          <div>
            <div className="text-xs font-semibold">Walk Assistant</div>
            <div className={`text-[10px] font-mono ${nightMode ? "text-slate-400" : "text-slate-500"}`}>
              Grounded in live route &amp; alerts
            </div>
          </div>
        </div>
        <button
          onClick={onToggle}
          aria-label="Close Walk Assistant"
          className={`p-1 rounded-lg transition ${nightMode ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100"}`}
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => {
              onChangeQuestion(prompt);
              onAsk(prompt);
            }}
            className={`px-2.5 py-1 rounded-full border text-[11px] transition ${
              nightMode
                ? "bg-slate-800/80 border-slate-700 text-slate-300 hover:border-cyan-400/60 hover:text-white"
                : "bg-slate-50 border-slate-200 text-slate-600 hover:border-[#0B6E7F] hover:text-[#0B6E7F]"
            }`}
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => onChangeQuestion(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onAsk()}
          placeholder="Ask about ice, strollers, lighting…"
          className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-[#0B6E7F]/40 ${
            nightMode
              ? "bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500"
              : "bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400"
          }`}
        />
        <button
          onClick={() => onAsk()}
          disabled={asking}
          className="px-4 py-2 rounded-xl bg-[#0B6E7F] hover:bg-[#095967] text-white text-xs font-semibold transition disabled:opacity-50 shrink-0"
        >
          {asking ? "…" : "Ask"}
        </button>
      </div>

      {reply && (
        <div
          className={`p-3 rounded-xl border text-xs leading-relaxed ${
            nightMode
              ? "bg-slate-900/90 border-cyan-500/30 text-slate-100"
              : "bg-[#F0F7F8] border-[#0B6E7F]/25 text-slate-800"
          }`}
        >
          <p>{reply.answer}</p>
          <div className={`mt-1.5 text-[9.5px] font-mono ${nightMode ? "text-cyan-400/80" : "text-[#0B6E7F]/80"}`}>
            {reply.poweredBy}
          </div>
        </div>
      )}
    </div>
  );
}
