"use client";

import { motion } from "framer-motion";
import { formatRuntime, formatTrackCount, type SideSummary } from "@/app/lib/tape-format";

interface SealedTracklistProps {
  summaries: Record<"A" | "B", SideSummary>;
  noteCount: number;
  accentColor: string;
}

const BAR_WIDTHS = ["72%", "54%", "66%", "48%", "60%"];

/**
 * Before the tape is inserted: a sealed J-card that shows what's inside
 * (sides, length, notes) without revealing the songs.
 */
export default function SealedTracklist({ summaries, noteCount, accentColor }: SealedTracklistProps) {
  const total = summaries.A.count + summaries.B.count;
  const runtime = formatRuntime(summaries.A.totalSec + summaries.B.totalSec);
  const rows = Math.min(5, Math.max(3, total));

  return (
    <motion.section
      aria-label="What's on this tape"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-[20px] border border-dashed border-hairline bg-warm-white/80 p-5 sm:p-6"
    >
      <p className="m-0 font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-muted">What&apos;s inside</p>
      <p className="m-0 mt-1.5 font-display text-xl italic text-ink" style={{ fontWeight: 700 }}>
        {formatTrackCount(total)}
        {runtime && <span className="text-ink-muted"> · {runtime}</span>}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {(["A", "B"] as const).map((s) =>
          summaries[s].count > 0 ? (
            <span
              key={s}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline-mid bg-cream px-2.5 py-1 font-mono text-[11px] text-ink-soft"
            >
              <span className="font-bold">Side {s}</span>
              <span className="text-muted">{summaries[s].count}</span>
            </span>
          ) : null
        )}
        {noteCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline-mid bg-cream px-2.5 py-1 font-mono text-[11px] text-ink-soft">
            <span className="font-bold">{noteCount}</span>
            <span className="text-muted">{noteCount === 1 ? "handwritten note" : "handwritten notes"}</span>
          </span>
        )}
      </div>

      {/* Redacted tracklist */}
      <ol className="m-0 mt-5 flex list-none flex-col gap-3 p-0" aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="w-5 font-mono text-xs font-bold text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
            <span className="h-8 w-8 flex-shrink-0 rounded-[8px] bg-cream-mid" />
            <span className="flex flex-1 flex-col gap-1.5">
              <span className="h-2.5 rounded-full bg-cream-mid animate-pulse" style={{ width: BAR_WIDTHS[i % BAR_WIDTHS.length] }} />
              <span className="h-2 rounded-full bg-cream" style={{ width: "32%" }} />
            </span>
          </li>
        ))}
      </ol>

      <p className="m-0 mt-5 flex items-center gap-2 text-[13px] text-ink-muted">
        <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: accentColor }} aria-hidden="true" />
        Insert the tape to unseal the tracklist.
      </p>
    </motion.section>
  );
}
