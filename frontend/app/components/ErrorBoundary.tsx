"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "Unexpected rendering error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FrostRoute UI error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F2F0EA] text-[#141C24] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FAF9F6] border border-[#D9D6CC] rounded-md p-6 space-y-3">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[#C2412D]">
              FrostRoute Recovery
            </div>
            <h1 className="text-base font-semibold">Something interrupted the map view.</h1>
            <p className="text-xs text-[#52606D] leading-relaxed">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded bg-[#141C24] hover:bg-[#0F5E6B] text-white text-xs font-semibold transition"
            >
              Reload Navigator
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
