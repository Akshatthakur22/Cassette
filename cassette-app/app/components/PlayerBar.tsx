"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef, useState, useCallback } from "react";
import { type Track, formatDuration } from "@/app/lib/fake-data";
import { playClickSound, playSkipSound, playSeekSound } from "@/app/lib/sounds";
import { trackClientEvent, EVENTS as CLIENT_EVENTS } from "@/app/lib/client-posthog";
import { updateBackgroundPlaybackState, initBackgroundPlayback } from "@/app/lib/background-playback";
import { playbackController } from "@/lib/playback/PlaybackController";
import { usePlaybackState } from "@/lib/playback/usePlaybackState";
import { PlaybackTrack } from "@/lib/playback/types";

interface PlayerBarProps {
  tracks: Track[];
  currentIndex: number;
  progress?: number;
  onSeek?: (ratio: number) => void;
  onTimeUpdate?: (elapsedSec: number, durationSec: number) => void;
  accentColor?: string;
}

/* ─── VU Meter bars (cosmetic, animated when playing) ───────────────────── */
function VUMeter({ isPlaying, accent }: { isPlaying: boolean; accent: string }) {
  const barCount = 5;
  return (
    <div
      className="flex items-end gap-[2px] flex-shrink-0"
      aria-hidden="true"
      style={{ height: 14, width: barCount * 5 + (barCount - 1) * 2 }}
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <motion.div
          key={i}
          style={{
            width: 4,
            borderRadius: 2,
            background: accent,
            opacity: isPlaying ? 0.8 : 0.2,
          }}
          animate={
            isPlaying
              ? {
                  height: [
                    4 + i * 1.5,
                    6 + Math.random() * 8,
                    3 + i * 1.2,
                    8 + Math.random() * 6,
                    4 + i * 1.5,
                  ],
                }
              : { height: 3 }
          }
          transition={
            isPlaying
              ? {
                  duration: 0.45 + i * 0.08,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: i * 0.07,
                }
              : { duration: 0.3 }
          }
        />
      ))}
    </div>
  );
}

/* ─── LCD ticker — scrolls long text horizontally ───────────────────────── */
function LCDTicker({ text, size = 12, color = "#B8C8A0" }: { text: string; size?: number; color?: string }) {
  const [offset, setOffset] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => { setOffset(0); }, [text]);

  useEffect(() => {
    const textEl = textRef.current;
    if (!textEl) return;
    const observer = new ResizeObserver(() => setTextWidth(textEl.scrollWidth));
    observer.observe(textEl);
    setTextWidth(textEl.scrollWidth);
    return () => observer.disconnect();
  }, [text]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const overflow = textWidth - container.offsetWidth;
    if (overflow <= 0) { setOffset(0); return; }

    const PAUSE = 1400;
    const SPEED = 38; // px/sec
    const TOTAL = PAUSE + (overflow / SPEED) * 1000 + PAUSE;
    let start: number | null = null;

    function tick(now: number) {
      if (!start) start = now;
      const t = now - start;
      if (t < PAUSE) setOffset(0);
      else if (t < PAUSE + (overflow / SPEED) * 1000)
        setOffset(-Math.min(((t - PAUSE) / 1000) * SPEED, overflow));
      else if (t < TOTAL) setOffset(-overflow);
      else start = now;
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [text, textWidth]);

  return (
    <div ref={containerRef} className="overflow-hidden flex-1 min-w-0">
      <span
        ref={textRef}
        className="whitespace-nowrap inline-block"
        style={{
          transform: `translateX(${offset}px)`,
          fontFamily: "'Courier New', Courier, monospace",
          fontSize: `${size}px`,
          letterSpacing: "0.04em",
          color,
          textShadow: "0 0 8px rgba(184,200,160,0.55), 0 0 2px rgba(184,200,160,0.35)",
        }}
      >
        {text}
      </span>
    </div>
  );
}

/* ─── Hardware button — deep bevel, physical feel ───────────────────────── */
function HardwareButton({
  children,
  onClick,
  "aria-label": label,
  active = false,
  size = "md",
  color,
  title,
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  "aria-label": string;
  active?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  color?: string;
  title?: string;
  disabled?: boolean;
}) {
  const sizeClasses =
    size === "xl"
      ? "w-14 h-14 rounded-full"
      : size === "lg"
      ? "w-11 h-11 rounded-xl"
      : "w-11 h-11 rounded-xl";

  return (
    <motion.button
      onClick={disabled ? undefined : onClick}
      aria-label={label}
      title={title}
      disabled={disabled}
      whileTap={{ scale: disabled ? 1 : 0.88, y: disabled ? 0 : 1.5 }}
      transition={{ type: "spring", stiffness: 420, damping: 18 }}
      className={`flex-shrink-0 flex items-center justify-center cursor-pointer border-0 outline-none relative ${sizeClasses} ${
        disabled ? "opacity-50 cursor-not-allowed" : ""
      }`}
      style={{
        background: active && color && !disabled
          ? `linear-gradient(175deg, ${color}E0 0%, ${color}A0 100%)`
          : disabled
          ? "linear-gradient(175deg, #3A3028 0%, #2A2018 100%)"
          : "linear-gradient(175deg, #5A5040 0%, #3A3028 55%, #28201A 100%)",
        boxShadow: disabled
          ? "0 2px 0 rgba(255,255,255,0.05) inset, 0 -2px 0 rgba(0,0,0,0.35) inset, 0 2px 4px rgba(0,0,0,0.45)"
          : active
          ? `0 1px 0 rgba(255,255,255,0.07) inset, 0 -1px 0 rgba(0,0,0,0.55) inset, 0 2px 6px rgba(0,0,0,0.55)`
          : `0 2px 0 rgba(255,255,255,0.10) inset, 0 -2px 0 rgba(0,0,0,0.55) inset, 0 3px 8px rgba(0,0,0,0.65)`,
      }}
    >
      {/* Active LED */}
      {active && !disabled && (
        <motion.span
          className="absolute"
          style={{
            top: 3,
            right: 3,
            width: 3,
            height: 3,
            borderRadius: "50%",
            background: color ?? "#FF4444",
            boxShadow: `0 0 5px ${color ?? "#FF4444"}`,
          }}
          animate={{ opacity: [1, 0.35, 1] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        />
      )}
      {/* Pulse ring on play */}
      {active && !disabled && (size === "lg" || size === "xl") && (
        <motion.span
          className={`absolute inset-0 pointer-events-none ${size === "xl" ? "rounded-full" : "rounded-xl"}`}
          style={{ border: `1.5px solid ${color ?? "#D4882A"}` }}
          animate={{ scale: [1, 1.2, 1.2], opacity: [0.5, 0, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      {children}
    </motion.button>
  );
}

/* ─── Main PlayerBar ─────────────────────────────────────────────────────── */
export default function PlayerBar({
  tracks,
  currentIndex,
  progress: propProgress,
  onSeek,
  onTimeUpdate,
  accentColor = "#D4882A",
}: PlayerBarProps) {
  const [showVideo, setShowVideo] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isButtonDisabled, setIsButtonDisabled] = useState(false); // Debounce flag
  const playbackState = usePlaybackState();
  const playbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    initBackgroundPlayback();
  }, []);

  // Map incoming tracks to PlaybackTrack format
  const mappedQueue: PlaybackTrack[] = tracks.map((t) => ({
    id: t.id,
    provider: t.provider ?? "youtube",
    providerTrackId: t.providerTrackId,
    title: t.title,
    artist: t.artist,
    artworkUrl: t.thumbnailUrl,
    side: (t.side as "A" | "B") || "A",
    durationSec: t.durationSec,
    personalNote: t.personalNote,
  }));

  const activeTrack = playbackState.currentTrack || mappedQueue[currentIndex] || null;
  const isPlaying = playbackState.isPlaying;
  // "Active" covers loading too, so the button shows pause (and can cancel)
  // while a song is starting instead of inviting more clicks.
  const isActive = playbackState.isPlaying || playbackState.isBuffering;
  const currentTime = playbackState.currentTime;
  const duration = playbackState.duration || activeTrack?.durationSec || 0;
  const progress = isDragging
    ? propProgress ?? (duration > 0 ? currentTime / duration : 0)
    : duration > 0
    ? currentTime / duration
    : propProgress ?? 0;

  // Sync state to callbacks & background playback helper
  useEffect(() => {
    if (currentTime >= 0 && duration > 0) {
      onTimeUpdate?.(currentTime, duration);
      if (activeTrack) {
        updateBackgroundPlaybackState(
          activeTrack.providerTrackId,
          currentTime,
          duration,
          isPlaying
        );
      }
    }
  }, [currentTime, duration, activeTrack, isPlaying, onTimeUpdate]);

  // Sync track selection with controller if changed externally
  const currentTrackIdRef = useRef<string | null>(null);
  // The tape view starts playback itself (playTrack); this only points an idle
  // player at the selected track so Play starts the right one.
  useEffect(() => {
    const targetTrack = mappedQueue[currentIndex];
    if (!targetTrack || targetTrack.id === currentTrackIdRef.current) return;
    currentTrackIdRef.current = targetTrack.id;
    const s = playbackController.getState();
    if (s.currentTrack?.id !== targetTrack.id && !s.isPlaying && !s.isBuffering) {
      playbackController.setQueue(mappedQueue, currentIndex);
    }
  }, [currentIndex, mappedQueue]);

  // Stop audio when leaving the tape (client-side navigation keeps the singleton alive).
  useEffect(() => {
    return () => playbackController.reset();
  }, []);

  // A browser that blocks scripted playback needs a tap on the YouTube player
  // itself, so reveal it in that case.
  const videoVisible =
    showVideo || (playbackState.needsInteraction && activeTrack?.provider === "youtube");

  // Short-lived "skipped" notice when a song can't be played.
  useEffect(() => {
    if (!playbackState.lastFailedTitle) return;
    const t = setTimeout(() => playbackController.clearFailureNotice(), 4000);
    return () => clearTimeout(t);
  }, [playbackState.lastFailedTitle]);

  // Debounced play/pause handler to prevent rapid clicks
  const handlePlayPause = useCallback(() => {
    if (isButtonDisabled) return;
    
    setIsButtonDisabled(true);
    playClickSound(true);

    if (isActive) {
      playbackController.pause();
    } else {
      // Resumes a paused song; starts the selected one if nothing is loaded.
      playbackController.play();
    }

    if (playbackTimeoutRef.current) clearTimeout(playbackTimeoutRef.current);
    playbackTimeoutRef.current = setTimeout(() => {
      setIsButtonDisabled(false);
    }, 300);
  }, [isActive, isButtonDisabled]);

  // Cleanup
  useEffect(() => {
    return () => {
      if (playbackTimeoutRef.current) clearTimeout(playbackTimeoutRef.current);
    };
  }, []);

  // Keyboard shortcut listener (Spacebar = toggle play/pause, Arrow keys = skip/seek)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        playClickSound(true);
        if (isActive) {
          playbackController.pause();
        } else {
          playbackController.play();
        }
      } else if (e.code === "ArrowRight" && e.shiftKey) {
        e.preventDefault();
        playSkipSound(true);
        playbackController.next();
      } else if (e.code === "ArrowLeft" && e.shiftKey) {
        e.preventDefault();
        playSkipSound(true);
        playbackController.previous();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive]);

  // ── Explicit Seek Handler (User-Initiated Only) ─────────────────────────
  const handleExplicitSeek = useCallback(
    (ratio: number) => {
      const targetSec = ratio * duration;
      onSeek?.(ratio);
      playbackController.seek(targetSec);
    },
    [duration, onSeek]
  );

  // ── Scrubber interaction ──────────────────────────────────────────────────
  function scrubAt(clientX: number, rect: DOMRect) {
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    handleExplicitSeek(ratio);
  }
  function handleScrubberMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setIsDragging(true);
    playSeekSound(true);
    scrubAt(e.clientX, rect);
    const handleMove = (ev: MouseEvent) => scrubAt(ev.clientX, rect);
    const handleUp = () => {
      setIsDragging(false);
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  }
  function handleScrubberTouch(e: React.TouchEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    setIsDragging(true);
    playSeekSound(true);
    scrubAt(e.touches[0].clientX, rect);
  }

  if (!activeTrack) return null;

  const displayDuration = duration;
  const elapsed = Math.round(currentTime);
  const sideLabel = activeTrack.side === "B" ? "B" : "A";

  const handleStop = () => {
    playClickSound(true);
    playbackController.pause();
    playbackController.seek(0);
  };
  const handlePrevious = () => {
    playSkipSound(true);
    playbackController.previous();
  };
  const handleNextTrack = () => {
    playSkipSound(true);
    playbackController.next();
  };
  const timeReadout = `${formatDuration(elapsed)} / ${displayDuration ? formatDuration(Math.round(displayDuration)) : "--:--"}`;
  const seekStep = duration > 0 ? 5 / duration : 0.01;

  const playButton = (size: "lg" | "xl") => (
    <HardwareButton
      size={size}
      onClick={handlePlayPause}
      aria-label={isActive ? "Pause" : "Play"}
      active={isActive}
      color={accentColor}
      disabled={isButtonDisabled}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={isActive ? "pause" : "play"}
          initial={{ opacity: 0, scale: 0.55 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.55 }}
          transition={{ duration: 0.09 }}
        >
          {isActive ? <PauseIcon size={size === "xl" ? 22 : 18} /> : <PlayIcon size={size === "xl" ? 22 : 18} />}
        </motion.div>
      </AnimatePresence>
    </HardwareButton>
  );
  const stopButton = (
    <HardwareButton
      size="md"
      onClick={handleStop}
      aria-label="Stop"
      color="#C03030"
      active={false}
      title="Stop"
    >
      <StopIcon size={12} />
    </HardwareButton>
  );
  const prevButton = (
    <HardwareButton size="md" onClick={handlePrevious} aria-label="Previous track" title="Previous">
      <RewindIcon size={14} />
    </HardwareButton>
  );
  const nextButton = (
    <HardwareButton size="md" onClick={handleNextTrack} aria-label="Next track" title="Next">
      <FastForwardIcon size={14} />
    </HardwareButton>
  );
  const videoButton = (
    <HardwareButton
      size="md"
      onClick={() => setShowVideo((v) => !v)}
      aria-label={showVideo ? "Hide video" : "Show video"}
      title={showVideo ? "Hide video" : "Show video"}
      active={showVideo}
      color={accentColor}
    >
      <VideoIcon accent={showVideo ? "#F5EFE0" : "#A89880"} />
    </HardwareButton>
  );

  return (
    <motion.div
      initial={{ y: 110, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.55, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="fixed bottom-0 left-0 right-0 z-50"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      role="region"
      aria-label="Tape player"
    >
      {/* ── OUTER CHASSIS ─────────────────────────────────────────── */}
      <div
        style={{
          background: "linear-gradient(180deg, #302820 0%, #1E1812 48%, #14100C 100%)",
          borderTop: "1px solid rgba(255,255,255,0.055)",
          borderRadius: "18px 18px 0 0",
          boxShadow:
            "0 -1px 0 rgba(255,255,255,0.03), " +
            "0 -14px 44px rgba(0,0,0,0.42), " +
            "0 -4px 18px rgba(0,0,0,0.32)",
        }}
      >
        {/* ── PROGRESS SCRUBBER — slim track, generous touch target ─── */}
        <div className="mx-auto max-w-3xl px-4 pt-2 sm:px-5">
          <div
            className="group relative w-full cursor-pointer"
            style={{ height: 20, touchAction: "none" }}
            onMouseDown={handleScrubberMouseDown}
            onTouchStart={handleScrubberTouch}
            onTouchMove={(e) => scrubAt(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
            onTouchEnd={() => setIsDragging(false)}
            onTouchCancel={() => setIsDragging(false)}
            role="slider"
            aria-label="Track progress"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${formatDuration(elapsed)} of ${formatDuration(Math.round(displayDuration || 0))}`}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") { e.preventDefault(); handleExplicitSeek(Math.min(1, progress + seekStep)); }
              if (e.key === "ArrowLeft") { e.preventDefault(); handleExplicitSeek(Math.max(0, progress - seekStep)); }
            }}
          >
            {/* Track */}
            <div
              className="absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full transition-[height] duration-150 group-hover:h-[6px]"
              style={{ height: isDragging ? 6 : 4, background: "#0D0A07", boxShadow: "inset 0 1px 2px rgba(0,0,0,0.6)" }}
            >
              {/* Fill */}
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${progress * 100}%`,
                  background: `linear-gradient(90deg, ${accentColor}80, ${accentColor})`,
                  boxShadow: `0 0 8px ${accentColor}80`,
                  transition: isDragging ? "none" : "width 0.5s linear",
                }}
              />
            </div>
            {/* Thumb */}
            <div
              className={`pointer-events-none absolute top-1/2 rounded-full transition-transform duration-150 ${
                isDragging ? "scale-100" : "scale-75 sm:scale-0 sm:group-hover:scale-100"
              }`}
              style={{
                left: `calc(${progress * 100}% - 7px)`,
                width: 14,
                height: 14,
                marginTop: -7,
                background: "#F5EFE0",
                boxShadow: `0 0 0 3px ${accentColor}, 0 2px 6px rgba(0,0,0,0.5)`,
                transition: isDragging ? "none" : undefined,
              }}
            />
          </div>
        </div>

        {/* ── DECK ──────────────────────────────────────────────────── */}
        <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-3 pb-3 pt-1 sm:flex-row sm:items-center sm:gap-2.5 sm:px-4 sm:pb-3">
          {/* Desktop-left: play + stop */}
          <div className="hidden flex-shrink-0 items-center gap-1.5 sm:flex">
            {playButton("lg")}
            {stopButton}
          </div>

          {/* LCD panel */}
          <div
            className="flex min-w-0 flex-1 items-center"
            style={{
              background: "linear-gradient(155deg, #182010 0%, #0C1208 100%)",
              border: "1.5px solid #0A0D07",
              borderRadius: 10,
              padding: "8px 12px",
              minHeight: 48,
              boxShadow:
                "0 0 0 1px rgba(255,255,255,0.025), " +
                "inset 0 2px 10px rgba(0,0,0,0.65), " +
                "inset 0 0 18px rgba(80,120,40,0.035)",
            }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTrack.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="flex w-full min-w-0 items-center gap-2.5"
              >
                {/* SIDE / VOICE badge */}
                {activeTrack.provider === "voice" ? (
                  <span
                    className="flex flex-shrink-0 items-center"
                    style={{
                      fontSize: "9px",
                      fontFamily: "'Courier New', monospace",
                      fontWeight: 700,
                      color: "#F59E0B",
                      background: "rgba(245, 158, 11, 0.16)",
                      border: "1px solid rgba(245, 158, 11, 0.4)",
                      borderRadius: 4,
                      padding: "2px 5px",
                      letterSpacing: "0.08em",
                    }}
                  >
                    VOICE
                  </span>
                ) : (
                  <span
                    className="flex flex-shrink-0 items-center justify-center"
                    style={{
                      fontSize: "10px",
                      fontFamily: "'Courier New', monospace",
                      fontWeight: 700,
                      color: accentColor,
                      background: `${accentColor}22`,
                      border: `1px solid ${accentColor}55`,
                      borderRadius: 4,
                      width: 20,
                      height: 20,
                    }}
                    aria-label={`Side ${sideLabel}`}
                  >
                    {sideLabel}
                  </span>
                )}

                <div className="flex min-w-0 flex-1 flex-col">
                  <LCDTicker text={activeTrack.title} size={13} />
                  <div
                    className="mt-0.5 flex min-w-0 items-center justify-between gap-2"
                    style={{ fontFamily: "'Courier New', Courier, monospace", fontSize: 11, color: "#7E8C68" }}
                  >
                    <span className="truncate">{activeTrack.provider === "voice" ? "Voice note" : activeTrack.artist || "Unknown artist"}</span>
                    <span className="flex-shrink-0 tabular-nums" aria-hidden="true">{timeReadout}</span>
                  </div>
                </div>

                <VUMeter isPlaying={isPlaying} accent={accentColor} />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Desktop-right: ◄◄ ►► + video */}
          <div className="hidden flex-shrink-0 items-center gap-1.5 sm:flex">
            {prevButton}
            {nextButton}
            {videoButton}
          </div>

          {/* Mobile transport row — play centred, within thumb reach */}
          <div className="flex items-center justify-between px-1 sm:hidden">
            {videoButton}
            <div className="flex items-center gap-3">
              {prevButton}
              {playButton("xl")}
              {nextButton}
            </div>
            {stopButton}
          </div>

          {/* WERK branding — right edge */}
          <div className="flex-shrink-0 hidden sm:flex items-end pb-0.5" aria-hidden="true">
            <span
              style={{
                fontSize: "8px",
                fontFamily: "'Courier New', monospace",
                letterSpacing: "0.28em",
                color: "rgba(255,255,255,0.12)",
                textTransform: "uppercase",
                writingMode: "vertical-lr",
                transform: "rotate(180deg)",
                lineHeight: 1,
              }}
            >
              WERK
            </span>
          </div>
        </div>

        {/* ── PERSONAL NOTE STRIP ──────────────────────────────────── */}
        <AnimatePresence>
          {isPlaying && activeTrack.personalNote && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
              style={{ borderTop: "1px solid rgba(255,255,255,0.035)" }}
            >
              <div className="flex items-start gap-2.5 px-4 py-2 max-w-3xl mx-auto">
                <div className="flex-shrink-0 mt-0.5" aria-hidden="true" style={{ opacity: 0.5 }}>
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M1 2.5h8M1 5h8M1 7.5h5" stroke="#8A9860" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </div>
                <p
                  style={{
                    fontSize: "11px",
                    lineHeight: 1.6,
                    color: "#7A8858",
                    fontFamily: "'Playfair Display', Georgia, serif",
                    fontStyle: "italic",
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  &ldquo;{activeTrack.personalNote}&rdquo;
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── PLAYBACK NOTICES ─────────────────────────────────────── */}
        {(playbackState.needsInteraction || playbackState.lastFailedTitle) && (
          <p
            role="status"
            className="text-center text-[11px] px-4 pb-2"
            style={{ color: "#E8DCC8", fontFamily: "monospace" }}
          >
            {playbackState.needsInteraction
              ? activeTrack.provider === "youtube"
                ? "Tap the video below to start the song."
                : "Tap play to start the song."
              : `Couldn't play "${playbackState.lastFailedTitle}" — skipped.`}
          </p>
        )}
      </div>

      {/* ── YOUTUBE PLAYER CONTAINER ────────────────────────────────────────── */}
      <div
        style={{
          background: "#0E0C08",
          borderTop: videoVisible ? "1px solid rgba(255,255,255,0.035)" : "none",
          overflow: "hidden",
          maxHeight: videoVisible ? 220 : 0,
          transition: "max-height 0.35s cubic-bezier(0.22,1,0.36,1)",
        }}
      >
        <div className="w-full max-w-xs mx-auto" style={{ aspectRatio: "16/9", padding: "8px 12px" }}>
          {/* YouTube player iframe target container */}
          <div
            id="yt-player-cassette"
            style={{
              width: "100%",
              height: "100%",
              minWidth: 180,
              minHeight: 102,
              borderRadius: 8,
              overflow: "hidden",
              background: "#100E08",
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}

/* ─── Icons ───────────────────────────────────────────────────────────────── */
function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <path d="M5 3L13 8L5 13V3Z" fill="#E8DCC8" />
    </svg>
  );
}
function PauseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none">
      <rect x="3" y="2.5" width="3.5" height="11" rx="1.5" fill="#E8DCC8" />
      <rect x="9.5" y="2.5" width="3.5" height="11" rx="1.5" fill="#E8DCC8" />
    </svg>
  );
}
function StopIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none">
      <rect x="2" y="2" width="8" height="8" rx="1.5" fill="#E8DCC8" />
    </svg>
  );
}
function RewindIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 13 13" fill="none">
      <path d="M6.5 6.5L12 2.5v8L6.5 6.5z" fill="#E8DCC8" />
      <path d="M1 6.5L6.5 2.5v8L1 6.5z" fill="#E8DCC8" />
    </svg>
  );
}
function FastForwardIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 13 13" fill="none">
      <path d="M6.5 6.5L1 2.5v8l5.5-4z" fill="#E8DCC8" />
      <path d="M12 6.5L6.5 2.5v8l5.5-4z" fill="#E8DCC8" />
    </svg>
  );
}
function VideoIcon({ accent }: { accent: string }) {
  return (
    <svg width="13" height="11" viewBox="0 0 13 11" fill="none">
      <rect x="0.5" y="0.5" width="8" height="10" rx="1.5" stroke={accent} strokeWidth="1" />
      <path d="M9 3.5L12.5 2v7L9 7.5V3.5z" fill={accent} />
    </svg>
  );
}
