/** Shared formatting + style helpers for the tape listening view. */

/** "18 min", "1 hr 4 min", "<1 min". Returns "" when nothing is known. */
export function formatRuntime(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return "";
  if (totalSec < 60) return "<1 min";
  const totalMin = Math.round(totalSec / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** Track count with the right noun. */
export function formatTrackCount(n: number): string {
  return `${n} ${n === 1 ? "track" : "tracks"}`;
}

export interface SideSummary {
  count: number;
  totalSec: number;
}

export function summarizeSides(
  tracks: { side: string; durationSec?: number | null }[]
): Record<"A" | "B", SideSummary> {
  const out = { A: { count: 0, totalSec: 0 }, B: { count: 0, totalSec: 0 } };
  for (const t of tracks) {
    const s = t.side === "B" ? "B" : "A";
    out[s].count += 1;
    out[s].totalSec += t.durationSec ?? 0;
  }
  return out;
}

/** Handwriting stack — Caveat is loaded by CassetteObject on every tape page. */
export const HANDWRITING_FONT = "'Caveat', 'Segoe Print', 'Bradley Hand', Georgia, serif";
export const DISPLAY_FONT = "'Playfair Display', Georgia, serif";
