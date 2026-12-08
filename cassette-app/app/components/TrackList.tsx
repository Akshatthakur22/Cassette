"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { type Track, formatDuration } from "@/app/lib/fake-data";
import { formatRuntime, formatTrackCount, HANDWRITING_FONT } from "@/app/lib/tape-format";
import { MediaAssetStatusBadge } from "./MediaAssetStatusBadge";

interface TrackListProps {
  tracks: Track[];
  currentIndex: number;
  isPlaying: boolean;
  side: "A" | "B";
  onSelectTrack: (index: number) => void;
  accentColor?: string;
  senderName?: string;
  mediaAssetStates?: Record<string, any>; // Media asset status for each track
}

/**
 * The tape's J-card: one side's tracklist, with artwork, the sender's
 * per-song liner notes, and a clear "now playing" state.
 */
export default function TrackList({
  tracks,
  currentIndex,
  isPlaying,
  side,
  onSelectTrack,
  accentColor = "#D4882A",
  senderName = "Sender",
  mediaAssetStates = {},
}: TrackListProps) {
  const sideTracks = tracks.filter((t) => t.side === side);
  const sideRuntime = formatRuntime(sideTracks.reduce((sum, t) => sum + (t.durationSec || 0), 0));
  // Notes are the heart of a tape, so they start open; the reader can fold them away.
  const [collapsedNotes, setCollapsedNotes] = useState<Record<string, boolean>>({});

  function toggleNote(id: string) {
    setCollapsedNotes((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <motion.div
      key={side}
      initial={{ opacity: 0, x: side === "A" ? -14 : 14 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: side === "A" ? 14 : -14 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="w-full"
    >
      <div
        className="overflow-hidden rounded-[20px] border border-hairline bg-warm-white"
        style={{ boxShadow: "0 1px 0 rgba(255,255,255,0.8) inset, 0 10px 30px rgba(80,40,0,0.07), 0 2px 6px rgba(80,40,0,0.05)" }}
      >
        {/* ── J-card spine ─────────────────────────────────────────────── */}
        <div
          className="flex items-center justify-between gap-3 border-b border-dashed border-hairline px-4 py-3 sm:px-5"
          style={{ background: "linear-gradient(180deg, #F8F2E4 0%, #F3EBD9 100%)" }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: accentColor }} aria-hidden="true" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-ink-soft">
              Side {side}
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-muted">
            {formatTrackCount(sideTracks.length)}
            {sideRuntime && ` · ${sideRuntime}`}
          </span>
        </div>

        {/* ── Tracks ───────────────────────────────────────────────────── */}
        {sideTracks.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
            <p className="font-display text-base italic text-ink-soft">Side {side} is blank.</p>
            <p className="text-xs text-muted">Nothing was recorded on this side.</p>
          </div>
        ) : (
          <ol className="divide-y divide-hairline-mid">
            {sideTracks.map((track, i) => {
              const globalIndex = tracks.findIndex((t) => t.id === track.id);
              const isActive = globalIndex === currentIndex;
              const isVoice = track.provider === "voice" || track.title.startsWith("Voice Recording");
              const isMediaAsset = track.provider === "media_asset";
              const note = track.personalNote?.trim();
              const isNoteOpen = Boolean(note) && !collapsedNotes[track.id];
              const mediaAssetState = mediaAssetStates[track.id];
              const noteId = `track-note-${track.id}`;

              return (
                <li key={track.id} className="relative" style={{ background: isActive ? `${accentColor}12` : undefined }}>
                  {/* Active marker — slides between rows */}
                  {isActive && (
                    <motion.span
                      layoutId={`track-active-${side}`}
                      aria-hidden="true"
                      className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full"
                      style={{ background: accentColor }}
                      transition={{ type: "spring", stiffness: 500, damping: 40 }}
                    />
                  )}

                  <div className="flex items-center pr-1.5 sm:pr-3">
                    <button
                      type="button"
                      onClick={() => onSelectTrack(globalIndex)}
                      className="group min-w-0 flex-1 cursor-pointer py-2.5 pl-3 pr-2 text-left transition-colors hover:bg-black/[0.02] active:bg-black/[0.04] sm:pl-4"
                      aria-label={`${isActive && isPlaying ? "Now playing" : "Play"} track ${i + 1}: ${track.title}${track.artist ? ` by ${track.artist}` : ""}`}
                      aria-current={isActive ? "true" : undefined}
                      style={{ touchAction: "manipulation" }}
                    >
                      <span className="flex w-full items-center gap-3">
                        <span
                          className="w-5 flex-shrink-0 text-center font-mono text-xs font-bold tabular-nums"
                          style={{ color: isActive ? accentColor : "var(--color-ink-faint)" }}
                        >
                          {String(i + 1).padStart(2, "0")}
                        </span>

                        <TrackArt
                          src={track.thumbnailUrl}
                          isVoice={isVoice}
                          isActive={isActive}
                          isPlaying={isActive && isPlaying}
                        />

                        <span className="flex min-w-0 flex-1 flex-col">
                          <span
                            className={`truncate text-[14px] leading-snug sm:text-[15px] ${isActive ? "font-semibold" : "font-medium"}`}
                            style={{ color: "var(--color-ink)" }}
                          >
                            {track.title}
                          </span>
                          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                            {isVoice && <Chip tone="voice">Voice note</Chip>}
                            {isMediaAsset && <Chip tone="mp3">MP3</Chip>}
                            {!isVoice && <span className="truncate">{track.artist || "Unknown artist"}</span>}
                          </span>
                        </span>

                        <span
                          className="flex-shrink-0 font-mono text-[12px] tabular-nums"
                          style={{ color: isActive ? accentColor : "var(--color-muted)" }}
                        >
                          {track.durationSec ? formatDuration(track.durationSec) : "—"}
                        </span>
                      </span>
                    </button>

                    {note && (
                      <button
                        type="button"
                        onClick={() => toggleNote(track.id)}
                        aria-expanded={isNoteOpen}
                        aria-controls={noteId}
                        aria-label={`${isNoteOpen ? "Hide" : "Show"} ${senderName}'s note for ${track.title}`}
                        title={isNoteOpen ? "Hide note" : "Show note"}
                        className="relative flex-shrink-0 cursor-pointer rounded-full transition-colors hover:bg-cream"
                        style={{ width: 44, height: 44, color: isNoteOpen ? "var(--color-terracotta)" : "var(--color-muted)" }}
                      >
                        <NoteIcon filled={isNoteOpen} />
                      </button>
                    )}
                  </div>

                  {mediaAssetState && (
                    <div className="pb-2.5 pl-[100px] pr-4 sm:pl-[104px]">
                      <MediaAssetStatusBadge
                        status={mediaAssetState.status}
                        mediaAssetId={mediaAssetState.id}
                        progress={mediaAssetState.progress}
                        error={mediaAssetState.error}
                      />
                    </div>
                  )}

                  {/* ── Handwritten liner note ──────────────────────────── */}
                  <AnimatePresence initial={false}>
                    {note && isNoteOpen && (
                      <motion.div
                        id={noteId}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="pb-4 pl-11 pr-4 pt-1.5 sm:pl-12 sm:pr-5">
                          <NoteSlip note={note} senderName={senderName} accentColor={accentColor} />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </motion.div>
  );
}

/* ─── Pieces ──────────────────────────────────────────────────────────────── */

function NoteSlip({ note, senderName, accentColor }: { note: string; senderName: string; accentColor: string }) {
  return (
    <figure
      className="relative m-0 rounded-md border px-3.5 pb-2.5 pt-3"
      style={{
        background: "#FFFBEC",
        borderColor: "#EFE2C0",
        boxShadow: "2px 3px 8px rgba(80,40,0,0.08)",
      }}
    >
      {/* Washi tape holding the slip down */}
      <span
        aria-hidden="true"
        className="absolute -top-2 left-5 h-4 w-12 rounded-[2px]"
        style={{ background: `${accentColor}55`, transform: "rotate(-4deg)", boxShadow: "0 1px 2px rgba(0,0,0,0.06)" }}
      />
      <blockquote
        className="m-0"
        style={{ backgroundImage: "repeating-linear-gradient(180deg, transparent 0, transparent 25px, rgba(160,112,58,0.16) 25px, rgba(160,112,58,0.16) 26px)" }}
      >
        <p className="m-0" style={{ fontFamily: HANDWRITING_FONT, fontSize: 20, lineHeight: "26px", color: "#3D2410", fontWeight: 600 }}>
          {note}
        </p>
      </blockquote>
      <figcaption className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: "#A0703A" }}>
        — {senderName}
      </figcaption>
    </figure>
  );
}

function TrackArt({
  src,
  isVoice,
  isActive,
  isPlaying,
}: {
  src?: string | null;
  isVoice: boolean;
  isActive: boolean;
  isPlaying: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed && !isVoice;
  // YouTube's hqdefault frames are 4:3 with letterbox bars; zoom past them.
  const zoom = src?.includes("ytimg.com") ? "scale-[1.36]" : "";

  return (
    <span
      className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-[10px]"
      style={{ background: isVoice ? "#FBEED3" : "var(--color-cream-mid)", boxShadow: "inset 0 0 0 1px rgba(28,20,10,0.06)" }}
      aria-hidden="true"
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover ${zoom}`}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center" style={{ color: isVoice ? "#B45309" : "var(--color-ink-faint)" }}>
          {isVoice ? <MicIcon /> : <MusicIcon />}
        </span>
      )}

      {/* Play / playing overlay */}
      <span
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-150 ${
          isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        }`}
        style={{ background: "rgba(28,20,10,0.5)" }}
      >
        {isPlaying ? <PlayingBars /> : <PlayGlyph />}
      </span>
    </span>
  );
}

function Chip({ tone, children }: { tone: "voice" | "mp3"; children: React.ReactNode }) {
  const styles =
    tone === "voice"
      ? { background: "#FEF3C7", color: "#92400E", borderColor: "#F7D88A" }
      : { background: "#EEF0FB", color: "#3D3589", borderColor: "#C9CCF0" };
  return (
    <span
      className="inline-flex flex-shrink-0 items-center rounded-full border px-1.5 py-px font-mono text-[10px] font-semibold uppercase tracking-wider"
      style={styles}
    >
      {children}
    </span>
  );
}

function PlayingBars() {
  return (
    <span className="flex h-3.5 items-end justify-center gap-[2px]">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-white"
          animate={{ height: ["4px", "14px", "4px"] }}
          transition={{ repeat: Infinity, duration: 0.8, delay: i * 0.16, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

function PlayGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
      <path d="M5 3.2L13 8L5 12.8V3.2Z" fill="#FFFDF8" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function MusicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </svg>
  );
}

function NoteIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.14 : 0} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" />
      <path d="M8 8.5h8M8 11.5h5" />
    </svg>
  );
}
