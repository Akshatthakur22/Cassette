"use client";

import { useRef, type KeyboardEvent } from "react";
import { motion } from "framer-motion";
import type { CassetteSide } from "./CassetteObject";
import { formatRuntime, formatTrackCount, type SideSummary } from "@/app/lib/tape-format";

interface TapeSideTabsProps {
  side: CassetteSide;
  onChange: (side: CassetteSide) => void;
  summaries: Record<CassetteSide, SideSummary>;
  accentColor: string;
  /** Side of the track that is currently playing, to show a live dot. */
  playingSide?: CassetteSide | null;
  /** id of the element these tabs control (for aria-controls). */
  panelId: string;
  reduceMotion?: boolean;
}

const SIDES: CassetteSide[] = ["A", "B"];

/**
 * Segmented "Side A / Side B" switch styled like a cassette deck selector.
 * Implements the WAI-ARIA tabs pattern: roving tabindex + arrow/Home/End keys.
 */
export default function TapeSideTabs({
  side,
  onChange,
  summaries,
  accentColor,
  playingSide = null,
  panelId,
  reduceMotion = false,
}: TapeSideTabsProps) {
  const tabRefs = useRef<Record<CassetteSide, HTMLButtonElement | null>>({ A: null, B: null });

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    let next: CassetteSide | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") next = side === "A" ? "B" : "A";
    else if (e.key === "Home") next = "A";
    else if (e.key === "End") next = "B";
    if (!next) return;
    e.preventDefault();
    if (next !== side) onChange(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Tape sides"
      className="relative grid w-full grid-cols-2 gap-1 rounded-2xl border border-hairline-mid bg-cream p-1"
      style={{ boxShadow: "inset 0 1px 3px rgba(80,40,0,0.07)" }}
    >
      {SIDES.map((s) => {
        const selected = side === s;
        const summary = summaries[s];
        const runtime = formatRuntime(summary.totalSec);
        const isLive = playingSide === s;
        const empty = summary.count === 0;

        return (
          <button
            key={s}
            ref={(el) => {
              tabRefs.current[s] = el;
            }}
            id={`side-tab-${s}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => !selected && onChange(s)}
            onKeyDown={handleKeyDown}
            className="relative w-full cursor-pointer rounded-xl px-2 py-2 transition-colors duration-200"
            style={{ minHeight: 56, touchAction: "manipulation" }}
          >
            {selected && (
              <motion.span
                layoutId="tape-side-tab-indicator"
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-ink"
                style={{ boxShadow: "0 6px 16px rgba(28,20,10,0.22), inset 0 1px 0 rgba(255,255,255,0.08)" }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
              />
            )}

            <span className="relative z-10 flex w-full items-center justify-center gap-2.5">
              {/* Side letter "spindle" */}
              <span
                aria-hidden="true"
                className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full font-mono text-[13px] font-bold transition-colors duration-200"
                style={{
                  background: selected ? accentColor : "var(--color-warm-white)",
                  color: selected ? "#FFFDF8" : "var(--color-ink-soft)",
                  border: selected ? "none" : "1px solid var(--color-hairline)",
                }}
              >
                {s}
              </span>

              <span className="flex min-w-0 flex-col items-start leading-tight">
                <span
                  className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.2em] transition-colors duration-200"
                  style={{ color: selected ? "#FFFDF8" : "var(--color-ink-soft)" }}
                >
                  Side {s}
                  {isLive && (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="sr-only">(now playing)</span>
                      {!reduceMotion && (
                        <span
                          className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-70"
                          style={{ background: accentColor }}
                        />
                      )}
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: accentColor }} />
                    </span>
                  )}
                </span>
                <span
                  className="mt-0.5 truncate text-[11px] transition-colors duration-200"
                  style={{ color: selected ? "rgba(255,253,248,0.66)" : "var(--color-muted)" }}
                >
                  {empty ? "Blank side" : runtime ? `${formatTrackCount(summary.count)} · ${runtime}` : formatTrackCount(summary.count)}
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
