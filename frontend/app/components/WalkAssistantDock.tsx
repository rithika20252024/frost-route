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
}: WalkAssistantDockProps) {
  return (
    <div className="border-t border-[#D9D6CC] bg-[#FAF9F6]">
      <div className="px-4 py-2 flex items-center justify-between gap-3">
        <button
          onClick={onToggle}
          className="flex items-center gap-2 text-xs font-semibold text-[#141C24] hover:text-[#0F5E6B] transition"
        >
          <MessageIcon className="w-4 h-4 text-[#0F5E6B]" />
          <span>Walk Assistant</span>
          <span className="hidden sm:inline text-[10px] font-mono font-normal text-[#7B8794]">
            · plain-English guidance
          </span>
        </button>

        {!open ? (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {SAMPLE_PROMPTS.slice(0, 2).map((prompt) => (
              <button
                key={prompt}
                onClick={() => {
                  onToggle();
                  onChangeQuestion(prompt);
                  onAsk(prompt);
                }}
                className="hidden md:inline-flex whitespace-nowrap px-2 py-1 rounded border border-[#D9D6CC] bg-white hover:border-[#0F5E6B] hover:text-[#0F5E6B] text-[11px] text-[#52606D] transition"
              >
                {prompt}
              </button>
            ))}
            <button
              onClick={onToggle}
              className="px-2.5 py-1 rounded bg-[#141C24] text-white text-[11px] font-medium hover:bg-[#0F5E6B] transition"
            >
              Ask
            </button>
          </div>
        ) : (
          <button
            onClick={onToggle}
            aria-label="Collapse assistant"
            className="p-1 rounded text-[#52606D] hover:bg-[#EAE7DF]"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="px-4 pb-3.5 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => {
                  onChangeQuestion(prompt);
                  onAsk(prompt);
                }}
                className="px-2.5 py-1 rounded border border-[#D9D6CC] bg-white hover:border-[#0F5E6B] hover:text-[#0F5E6B] text-[11px] text-[#52606D] transition"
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
              placeholder="Ask about ice, stroller access, lighting, or reroutes…"
              className="flex-1 min-w-0 px-3 py-2 rounded border border-[#D9D6CC] bg-white text-xs text-[#141C24] placeholder:text-[#7B8794] focus:outline-none focus:border-[#0F5E6B] focus:ring-1 focus:ring-[#0F5E6B]"
            />
            <button
              onClick={() => onAsk()}
              disabled={asking}
              className="px-4 py-2 rounded bg-[#0F5E6B] hover:bg-[#0B4B55] text-white text-xs font-semibold transition disabled:opacity-50 shrink-0"
            >
              {asking ? "Checking…" : "Ask"}
            </button>
          </div>

          {reply && (
            <div className="p-3 rounded bg-white border-l-2 border-l-[#0F5E6B] border border-[#D9D6CC] text-xs text-[#141C24] leading-relaxed">
              <p>{reply.answer}</p>
              <div className="mt-1.5 text-[10px] font-mono text-[#7B8794]">{reply.poweredBy}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
