"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import CassetteObject, { type CassetteSide, type TapeColorKey } from "./CassetteObject";
import CassetteInsertDeck from "./CassetteInsertDeck";
import PlayerBar from "./PlayerBar";
import TrackList from "./TrackList";
import ShareButton from "./ShareButton";
import ReportTapeButton from "./ReportTapeButton";
import CaseOpeningGate from "./CaseOpeningGate";
import { PosterImage } from "./PosterImage";
import { BackgroundImage } from "./BackgroundImage";
import { PlaylistMetadataSection } from "./PlaylistMetadataSection";
import { PlaylistMetadataBadge } from "./PlaylistMetadataBadge";
import TapeSideTabs from "./TapeSideTabs";
import LinerNotes from "./LinerNotes";
import SealedTracklist from "./SealedTracklist";
import TapeMomentSheet, { MiniCassetteArt } from "./TapeMomentSheet";
import { summarizeSides, formatRuntime, formatTrackCount, DISPLAY_FONT, HANDWRITING_FONT } from "@/app/lib/tape-format";
import { recordView } from "@/app/actions/tape";
import { trackClientEvent, EVENTS as CLIENT_EVENTS } from "@/app/lib/client-posthog";
import { playFlipSound } from "@/app/lib/sounds";
import { trackPlaylistView } from "@/app/lib/playlist-metadata";
import type { TapeWithTracks, TrackRow } from "@/app/lib/types";
import { useReduceMotion } from "@/app/lib/use-reduce-motion";
import { useWakeLock } from "@/app/lib/useWakeLock";
import { MediaSessionInit } from "@/lib/playback/MediaSessionInit";
import { playbackController } from "@/lib/playback/PlaybackController";
import { usePlaybackState } from "@/lib/playback/usePlaybackState";
import type { PlaybackTrack } from "@/lib/playback/types";
import { getStableImageNumber } from "@/app/lib/accessibility";
import { useMediaAssetStates } from "@/app/hooks/useMediaAssetStates";

interface Props {
  tape: TapeWithTracks;
  isPreview?: boolean;
}

/* ─── Tape accent colors for PlayerBar tint ─────────────────────────────── */
const ACCENT_BY_STYLE: Record<string, string> = {
  cream: "#A07840", cherry: "#E84060", peach: "#E8703A", butter: "#D4A820",
  sky: "#38A8E8", pool: "#1A9898", lavender: "#9060C8", mint: "#28A858",
  transparent: "#38A8E8", smoky: "#9060C8",
  classic: "#D4882A", y2k: "#D040F0", love: "#D45A6A", road_trip: "#5B7FA6",
  school: "#4A5F8F", summer: "#F5A623",
};

/* ─── Error / Empty fallbacks ────────────────────────────────────────────── */
function FallbackScreen({ kicker, title, body, children }: { kicker: string; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center text-ink" style={{ background: "var(--color-paper)" }}>
      <div className="relative z-10 flex max-w-sm flex-col items-center">
        <p className="m-0 mb-3 font-mono text-[11px] font-bold uppercase tracking-[0.28em] text-muted">{kicker}</p>
        <h1 className="m-0 text-[30px] italic text-ink" style={{ fontFamily: DISPLAY_FONT, fontWeight: 700, lineHeight: 1.15 }}>
          {title}
        </h1>
        <p className="m-0 mt-3 text-[15px] leading-relaxed text-ink-muted">{body}</p>
        {children && <div className="mt-7 flex flex-wrap items-center justify-center gap-3">{children}</div>}
      </div>
    </div>
  );
}

function ErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <FallbackScreen kicker="Tape jam" title="The tape got stuck." body="Something went wrong while loading this tape. A quick rewind usually fixes it.">
      <button type="button" onClick={onRetry} className="btn-primary">
        Try again
      </button>
    </FallbackScreen>
  );
}

function EmptyScreen({ isPreview }: { isPreview: boolean }) {
  return (
    <FallbackScreen kicker="Blank tape" title="Nothing recorded yet." body="This tape doesn't have any tracks on it yet.">
      {isPreview && (
        <a href="." className="btn-ghost" style={{ textDecoration: "none" }}>
          ← Add tracks
        </a>
      )}
    </FallbackScreen>
  );
}

export default function TapeViewClient({ tape, isPreview = false }: Props) {
  const reduceMotion = useReduceMotion();

  // Keep the tape index in sync with the background media-processing jobs.
  // Only processed-MP3 tracks have a job to watch; YouTube/voice tracks don't.
  const mediaAssetTracks = useMemo(
    () => tape.tracks.filter((t) => t.provider === "media_asset"),
    [tape.tracks]
  );
  const mediaAssetStates = useMediaAssetStates({
    tracks: mediaAssetTracks,
    enabled: true,
    pollInterval: 3000,
  });

  // Gate + playback state
  const [opened, setOpened] = useState(isPreview);
  const [inserted, setInserted] = useState(false);
  const [inserting, setInserting] = useState(false);
  const [side, setSide] = useState<CassetteSide>("A");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const durationRef = useRef<number>(240);

  // UI overlay states
  const [sideADone, setSideADone] = useState(false);         // "Side A is done"
  const [tapeDone, setTapeDone] = useState(false);           // "That's the whole tape"
  const [showFlipRitual, setShowFlipRitual] = useState(false); // physical flip animation
  const [flipPhase, setFlipPhase] = useState<"ejecting" | "flipped" | "inserting" | "done">("ejecting");
  const [showMakeOne, setShowMakeOne] = useState(false);
  const [showDedication, setShowDedication] = useState(true);
  const [hasError, setHasError] = useState(false);

  // Restore gate state from sessionStorage on mount (skip gate on refresh)
  useEffect(() => {
    if (isPreview) {
      setInserted(true);
      return;
    }
    try {
      const openedStored = sessionStorage.getItem(`tape_opened_${tape.publicId || tape.id}`);
      const insertedStored = sessionStorage.getItem(`tape_inserted_${tape.publicId || tape.id}`);
      if (openedStored === "true") {
        setOpened(true);
      }
      if (insertedStored === "true") {
        setInserted(true);
      }
    } catch {}
  }, [isPreview, tape.publicId, tape.id]);

  const handleGateOpen = useCallback(() => {
    setOpened(true);
    try {
      sessionStorage.setItem(`tape_opened_${tape.publicId || tape.id}`, "true");
    } catch {}
  }, [tape.publicId, tape.id]);

  // Record view on mount
  useEffect(() => {
    if (!isPreview) {
      const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      recordView(tape.id, sessionId).catch(() => {});
      
      // Track playlist metadata if present
      trackClientEvent(
        "tape_viewed",
        trackPlaylistView(tape.id, {
          playlistSourceId: tape.playlistSourceId,
          playlistSourceUrl: tape.playlistSourceUrl,
          playlistName: tape.playlistName,
        })
      );

    }
  }, [tape.id, isPreview, tape.playlistSourceId, tape.playlistSourceUrl, tape.playlistName, tape.tracks]);

  // Error handler
  useEffect(() => {
    const handler = (e: ErrorEvent) => {
      // Only a crash in our own code should replace the tape with an error
      // screen. Cross-origin noise (the YouTube iframe API reports "Script
      // error." with no details) and benign browser warnings are ignored.
      if (!e.error || /ResizeObserver/i.test(e.message || "")) return;
      if (e.filename && !e.filename.startsWith(window.location.origin)) return;
      console.error(e.error);
      setHasError(true);
    };
    window.addEventListener("error", handler);
    return () => window.removeEventListener("error", handler);
  }, []);

  const tracks = useMemo(() => (tape.tracks as TrackRow[]) ?? [], [tape.tracks]);
  const accessibleTracks = tracks.map((track) => ({
    id: track.id,
    title: track.title,
    artist: track.artist ?? "Unknown",
    note: track.personalNote ?? undefined,
    duration: track.durationSec ?? undefined,
  }));
  const currentTrack = tracks[currentIndex];
  const accentColor = ACCENT_BY_STYLE[tape.style ?? "cream"] ?? "#D4882A";
  const sideSummaries = useMemo(() => summarizeSides(tracks), [tracks]);
  const noteCount = useMemo(() => tracks.filter((t) => t.personalNote?.trim()).length, [tracks]);
  const recipientName = tape.recipientName || "You";
  const tapeTitle = tape.title ?? "Untitled Tape";
  const makeOneBackHref = `/create?for=${encodeURIComponent(tape.senderName)}&from=${tape.publicId}`;
  const trackMakeOneBack = (source: string) =>
    trackClientEvent(CLIENT_EVENTS.MAKE_ONE_BACK_CLICKED, { tapeId: tape.publicId, senderName: tape.senderName, source });

  // Show Make One Back after listening a bit
  useEffect(() => {
    if (currentIndex >= 1) setShowMakeOne(true);
  }, [currentIndex]);

  // Extract YouTube video ID
  const extractVideoId = (urlOrId: string): string => {
    if (!urlOrId) return "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(urlOrId)) return urlOrId;
    try {
      const url = new URL(urlOrId);
      if (url.hostname.includes("youtube.com") && url.searchParams.has("v"))
        return url.searchParams.get("v") || "";
      if (url.hostname.includes("youtube.com") && url.pathname.startsWith("/shorts/"))
        return url.pathname.replace("/shorts/", "");
      if (url.hostname === "youtu.be") return url.pathname.slice(1);
    } catch {}
    return urlOrId;
  };

  const playerTracks = tracks.map(t => ({
    id: t.id,
    side: t.side as CassetteSide,
    position: t.position,
    title: t.title,
    artist: t.artist ?? "Unknown",
    thumbnailUrl: t.thumbnailUrl ?? "",
    provider: (t.provider ?? "youtube") as "youtube" | "voice" | "media_asset",
    providerTrackId:
      t.provider === "voice" || t.provider === "media_asset"
        ? (t.mediaAssetId ?? t.providerTrackId)
        : extractVideoId(t.providerTrackId),
    personalNote: t.personalNote ?? undefined,
    durationSec: t.durationSec ?? 0,
  }));

  // ── Playback ───────────────────────────────────────────────────────────
  // This component decides WHICH track plays (side A/B rules, end of tape);
  // the shared playbackController plays it and reports when it ends or fails.
  const playbackState = usePlaybackState();
  const isPlaying = playbackState.isPlaying || playbackState.isBuffering;

  const playbackQueue: PlaybackTrack[] = useMemo(
    () =>
      playerTracks.map((t) => ({
        id: t.id,
        provider: t.provider,
        providerTrackId: t.providerTrackId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.thumbnailUrl,
        side: t.side,
        durationSec: t.durationSec,
        personalNote: t.personalNote,
      })),
    // playerTracks is derived from tape.tracks on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tape.tracks]
  );
  const queueRef = useRef(playbackQueue);
  const currentIndexRef = useRef(currentIndex);
  useEffect(() => {
    queueRef.current = playbackQueue;
  }, [playbackQueue]);
  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  /** Select a track and start it. Must run from a user action or track end. */
  const playAt = useCallback((index: number) => {
    const queue = queueRef.current;
    const track = queue[index];
    if (!track) return;
    currentIndexRef.current = index;
    setCurrentIndex(index);
    setSide(track.side);
    setProgress(0);
    void playbackController.playTrack(track, queue);
  }, []);

  const handleNext = useCallback(() => {
    const queue = queueRef.current;
    const idx = currentIndexRef.current;
    const next = idx + 1;
    if (next >= queue.length) {
      void playbackController.pause();
      setTapeDone(true);
      return;
    }
    // Crossing A → B: pause and show the "flip the tape" moment
    if (queue[idx]?.side === "A" && queue[next].side === "B") {
      void playbackController.pause();
      setSideADone(true);
      return;
    }
    playAt(next);
  }, [playAt]);

  const handlePrev = useCallback(() => {
    playAt(Math.max(0, currentIndexRef.current - 1));
  }, [playAt]);

  // Buttons, keyboard and lock-screen controls all go through these.
  useEffect(() => {
    playbackController.setNavigator({ next: handleNext, previous: handlePrev });
    const offTrackEnd = playbackController.onTrackEnd(() => handleNext());
    return () => {
      offTrackEnd();
      playbackController.setNavigator(null);
    };
  }, [handleNext, handlePrev]);

  const [interruptedByBackground, setInterruptedByBackground] = useState(false);

  // Screen Wake Lock — keeps screen active during active viewing
  useWakeLock(isPlaying);

  const handleSelectTrack = useCallback((index: number) => {
    playAt(index);
    // If they manually select a B-side track, clear the A-done gate
    if (playerTracks[index]?.side === "B") setSideADone(false);
    setTapeDone(false);
    // Prefetch upcoming tracks for smooth playback
    try {
      const { prefetchNextTracks } = require("@/app/lib/playlist-prefetch");
      if (prefetchNextTracks) {
        prefetchNextTracks(
          tracks.map(t => ({
            videoId: t.providerTrackId,
            title: t.title,
            durationSec: t.durationSec,
            thumbnailUrl: t.thumbnailUrl,
            channelTitle: t.artist,
          })),
          index
        );
      }
    } catch (e) {
      console.debug("Prefetch not available", e);
    }
  }, [tracks, playAt, playerTracks]);

  // ── INSERT TAPE — handled by CassetteInsertDeck, state lives here ─────

  // ── PHYSICAL FLIP ritual ───────────────────────────────────────────────
  function handleFlipRitual() {
    setSideADone(false);
    setShowFlipRitual(true);
    setFlipPhase("ejecting");

    // Phase timeline
    setTimeout(() => setFlipPhase("flipped"), 700);
    setTimeout(() => setFlipPhase("inserting"), 1500);
    setTimeout(() => {
      setFlipPhase("done");
      playFlipSound();
    }, 2200);
    setTimeout(() => {
      setShowFlipRitual(false);
      // Switch to side B
      setSide("B");
      const firstBIdx = tracks.findIndex(t => t.side === "B");
      if (firstBIdx !== -1) playAt(firstBIdx);
    }, 2700);
  }

  // ── SWITCH SIDE (fast path — no ritual) ───────────────────────────────
  function handleSwitchSide(newSide: CassetteSide) {
    setSide(newSide);
    const firstIdx = tracks.findIndex(t => t.side === newSide);
    if (firstIdx !== -1 && tracks[currentIndex]?.side !== newSide) {
      if (isPlaying) {
        playAt(firstIdx);
      } else {
        setCurrentIndex(firstIdx);
        setProgress(0);
      }
    }
    setSideADone(false);
    setTapeDone(false);
  }

  // ── Error fallback ─────────────────────────────────────────────────────
  if (hasError) {
    return (
      <ErrorScreen onRetry={() => window.location.reload()} />
    );
  }

  if (tracks.length === 0) {
    return (
      <EmptyScreen isPreview={isPreview} />
    );
  }

  // ── Cassette visual state ─────────────────────────────────────────────
  const cassetteState = inserting
    ? "inserting"
    : showFlipRitual
      ? flipPhase === "ejecting" ? "ejecting" : flipPhase === "flipped" ? "flipping" : "inserting"
    : !inserted
      ? "idle"
    : isPlaying
      ? "playing"
      : "paused";

  const totalRuntime = formatRuntime(sideSummaries.A.totalSec + sideSummaries.B.totalSec);
  const playingSide = isPlaying && currentTrack ? (currentTrack.side as CassetteSide) : null;
  const hasPlaylist = Boolean(tape.playlistSourceId || tape.playlistName);
  const ease = [0.22, 1, 0.36, 1] as const;

  return (
    <div
      className="relative min-h-screen w-full overflow-x-clip text-ink"
      style={{ background: "var(--color-paper)" }}
    >
      <MediaSessionInit />
      {/* Background decorative image */}
      <BackgroundImage
        imageNumber={getStableImageNumber(tape.id, 20)}
        opacity={0.5}
        blendMode="normal"
        position="top-right"
      />

      {/* Paper wash so the illustration stays a texture, not a distraction */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            "radial-gradient(120% 80% at 50% 0%, rgba(250,246,239,0.72) 0%, rgba(250,246,239,0.9) 55%, rgba(250,246,239,0.96) 100%)",
        }}
      />

      {/* Content wrapper */}
      <div className="relative z-10">
        <div className="absolute left-4 top-24 z-0 hidden opacity-50 2xl:block">
          <PosterImage imageNumber={14} width={80} height={110} rotation={-12} />
        </div>

      {/* ── CASE OPENING GATE ──────────────────────────────────────────── */}
      <AnimatePresence>
        {!opened && (
          <CaseOpeningGate
            title={tapeTitle}
            senderName={tape.senderName}
            recipientName={recipientName}
            style={(tape.style ?? "cream") as any}
            onOpen={handleGateOpen}
          />
        )}
      </AnimatePresence>

      {/* ── MAIN CONTENT ─────────────────────────────────────────────────── */}
      <div
        className={`mx-auto flex w-full max-w-5xl flex-col px-4 sm:px-6 lg:px-8 ${
          inserted
            ? "pb-[calc(210px+env(safe-area-inset-bottom))] sm:pb-[calc(170px+env(safe-area-inset-bottom))]"
            : "pb-12"
        }`}
      >
        {/* Top bar */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="flex items-center justify-between gap-3 pt-4 sm:pt-6"
        >
          <Link
            href="/"
            aria-label="CASSETTE — home"
            className="inline-flex items-center gap-2 rounded-full py-1 pr-2 text-ink-soft transition-opacity hover:opacity-70"
            style={{ textDecoration: "none" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.3em]">Cassette</span>
          </Link>

          {isPreview ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-marigold/60 bg-warm-white/80 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-henna">
              <span className="h-1.5 w-1.5 rounded-full bg-marigold" aria-hidden="true" />
              Preview
            </span>
          ) : (
            <a
              href={makeOneBackHref}
              onClick={() => trackMakeOneBack("header")}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-hairline bg-warm-white/80 px-4 text-[13px] font-medium text-ink-soft transition-colors hover:border-marigold hover:text-ink"
              style={{ textDecoration: "none", backdropFilter: "blur(4px)" }}
            >
              <span aria-hidden="true">+</span> Make a tape
            </a>
          )}
        </motion.header>

        {/* Hero — who it's for */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15, ease }}
          className="mx-auto mt-7 flex max-w-2xl flex-col items-center text-center sm:mt-10"
        >
          <p className="m-0 font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-muted">A tape made for</p>
          <h1
            className="m-0 mt-2 break-words italic text-ink"
            style={{ fontFamily: DISPLAY_FONT, fontWeight: 800, fontSize: "clamp(36px, 10vw, 60px)", lineHeight: 1.04, letterSpacing: "-0.015em", maxWidth: "100%" }}
          >
            {recipientName}
          </h1>
          <p className="m-0 mt-3 max-w-full text-[15px] leading-relaxed text-ink-muted sm:text-base">
            <span className="italic text-ink-soft" style={{ fontFamily: DISPLAY_FONT }}>&ldquo;{tapeTitle}&rdquo;</span>
            <span className="mx-2 text-ink-faint" aria-hidden="true">·</span>
            <span>from </span>
            <span className="break-words" style={{ fontFamily: HANDWRITING_FONT, fontSize: "1.45em", fontWeight: 700, color: "var(--color-terracotta)", lineHeight: 1 }}>
              {tape.senderName}
            </span>
          </p>

          <ul className="m-0 mt-4 flex list-none flex-wrap items-center justify-center gap-2 p-0">
            <MetaPill>{formatTrackCount(tracks.length)}</MetaPill>
            {totalRuntime && <MetaPill>{totalRuntime}</MetaPill>}
            {noteCount > 0 && <MetaPill>{noteCount} {noteCount === 1 ? "note" : "notes"}</MetaPill>}
            {hasPlaylist && (
              <li>
                <PlaylistMetadataBadge
                  playlistSourceId={tape.playlistSourceId}
                  playlistSourceUrl={tape.playlistSourceUrl}
                  playlistName={tape.playlistName}
                  size="small"
                />
              </li>
            )}
          </ul>
        </motion.section>

        {/* Graceful Resume Banner if interrupted by lock/backgrounding */}
        <AnimatePresence>
          {interruptedByBackground && !isPlaying && (
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="mx-auto mt-4 flex items-center justify-between gap-3 rounded-full border border-marigold/50 bg-warm-white py-1.5 pl-4 pr-1.5 shadow-sm"
            >
              <span className="text-xs font-medium text-ink-soft">Tape paused while you stepped away</span>
              <button
                type="button"
                onClick={() => {
                  void playbackController.play();
                  setInterruptedByBackground(false);
                }}
                className="rounded-full px-4 text-xs font-semibold text-white transition-transform active:scale-95"
                style={{ background: accentColor }}
              >
                Resume
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Tape layout: one column on phones, two on desktop ─────────── */}
        <div className="mt-7 grid grid-cols-1 gap-4 sm:mt-9 sm:gap-5 lg:mt-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:gap-x-10 lg:gap-y-5">
          {/* Cassette / deck */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2, ease }}
            className="mx-auto w-full max-w-lg lg:col-start-1 lg:row-start-1 lg:max-w-none"
          >
            {inserted ? (
              <CassetteObject
                side={side}
                isPlaying={isPlaying}
                title={tapeTitle}
                recipientName={recipientName}
                senderName={tape.senderName}
                style={(tape.style ?? "cream") as TapeColorKey}
                onFlipSide={() => handleSwitchSide(side === "A" ? "B" : "A")}
                showFlipButton
                progress={progress}
                cassetteState={cassetteState}
              />
            ) : (
              <CassetteInsertDeck
                tapeStyle={(tape.style ?? "cream") as TapeColorKey}
                onInserted={() => {
                  setInserting(false);
                  setInserted(true);
                }}
              >
                <CassetteObject
                  side={side}
                  isPlaying={false}
                  title={tapeTitle}
                  recipientName={recipientName}
                  senderName={tape.senderName}
                  style={(tape.style ?? "cream") as TapeColorKey}
                  showFlipButton={false}
                  progress={0}
                  cassetteState="idle"
                />
              </CassetteInsertDeck>
            )}
          </motion.div>

          {/* Tracklist column */}
          <div className="mx-auto flex w-full max-w-lg flex-col gap-3 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:max-w-none">
            {inserted ? (
              <>
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.1 }}
                >
                  <TapeSideTabs
                    side={side}
                    onChange={handleSwitchSide}
                    summaries={sideSummaries}
                    accentColor={accentColor}
                    playingSide={playingSide}
                    panelId="tape-tracklist"
                    reduceMotion={reduceMotion}
                  />
                </motion.div>

                <motion.div
                  id="tape-tracklist"
                  role="tabpanel"
                  aria-labelledby={`side-tab-${side}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.2 }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <TrackList
                      key={side}
                      tracks={playerTracks}
                      currentIndex={currentIndex}
                      isPlaying={isPlaying}
                      side={side}
                      onSelectTrack={handleSelectTrack}
                      accentColor={accentColor}
                      senderName={tape.senderName}
                      mediaAssetStates={mediaAssetStates}
                    />
                  </AnimatePresence>
                </motion.div>

                {hasPlaylist && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.25 }}
                  >
                    <PlaylistMetadataSection
                      playlistSourceId={tape.playlistSourceId}
                      playlistSourceUrl={tape.playlistSourceUrl}
                      playlistName={tape.playlistName}
                      senderName={tape.senderName}
                    />
                  </motion.div>
                )}
              </>
            ) : (
              <SealedTracklist summaries={sideSummaries} noteCount={noteCount} accentColor={accentColor} />
            )}
          </div>

          {/* Liner notes */}
          {inserted && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.3 }}
              className="mx-auto w-full max-w-lg lg:col-start-1 lg:row-start-2 lg:max-w-none"
            >
              <LinerNotes
                dedication={tape.dedication}
                senderName={tape.senderName}
                recipientName={recipientName}
                accentColor={accentColor}
                defaultOpen={showDedication}
              />
            </motion.div>
          )}

          {/* Pass it on */}
          {inserted && (
            <motion.section
              aria-label="Share or reply"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.35 }}
              className="mx-auto w-full max-w-lg self-start rounded-[20px] border border-hairline bg-warm-white/90 p-4 sm:p-5 lg:col-start-1 lg:row-start-3 lg:max-w-none"
              style={{ boxShadow: "0 10px 30px rgba(80,40,0,0.06)" }}
            >
              <AnimatePresence initial={false}>
                {showMakeOne && !isPreview && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.4, ease }}
                    className="overflow-hidden"
                  >
                    <div className="mb-4 flex flex-col gap-3 border-b border-dashed border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="m-0 text-[15px] italic text-ink" style={{ fontFamily: DISPLAY_FONT, fontWeight: 700 }}>
                          Send one back?
                        </p>
                        <p className="m-0 mt-0.5 text-[13px] text-ink-muted">Make a tape for {tape.senderName} — no sign-up.</p>
                      </div>
                      <a
                        href={makeOneBackHref}
                        onClick={() => trackMakeOneBack("inline")}
                        className="btn-primary flex-shrink-0 text-sm"
                        style={{ textDecoration: "none", padding: "12px 22px" }}
                      >
                        Make one back
                      </a>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="m-0 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-muted">Pass it on</p>
                  <p className="m-0 mt-0.5 text-[13px] text-ink-muted">Know someone who&apos;d love this tape? Send them the link.</p>
                </div>
                <div className="flex flex-shrink-0 items-center justify-between gap-2 sm:justify-end">
                  <ShareButton
                    title={tape.title ?? "A tape was made for you"}
                    senderName={tape.senderName}
                    publicId={tape.publicId}
                    tapeId={tape.id}
                  />
                  {!isPreview && <ReportTapeButton tapeId={tape.id} publicId={tape.publicId} />}
                </div>
              </div>
            </motion.section>
          )}
        </div>
      </div>

      {/* End of Content wrapper */}
      </div>

      {/* ── PLAYER BAR ──────────────────────────────────────────────────── */}
      {inserted && (
        <PlayerBar
          tracks={playerTracks}
          currentIndex={currentIndex}
          progress={progress}
          onSeek={ratio => setProgress(ratio)}
          onTimeUpdate={(elapsed, duration) => {
            durationRef.current = duration;
            setProgress(elapsed / duration);
          }}
          accentColor={accentColor}
        />
      )}

      {/* Listening "moments" sit outside the content stacking context so they
          cover the fixed player bar. */}
      {/* ── SIDE A DONE ─────────────────────────────────────────────────── */}
      <TapeMomentSheet
        open={sideADone}
        kicker="Side A is done"
        title="Flip the tape."
        body={`Side B is waiting — ${sideSummaries.B.count} more ${sideSummaries.B.count === 1 ? "track" : "tracks"} from ${tape.senderName}.`}
        art={<MiniCassetteArt accentColor={accentColor} side="B" />}
        primary={{ label: "Flip to Side B", onClick: handleFlipRitual }}
        secondary={{ label: "Stay on Side A", onClick: () => setSideADone(false) }}
        onDismiss={() => setSideADone(false)}
        reduceMotion={reduceMotion}
      />

      {/* ── FLIP RITUAL OVERLAY ─────────────────────────────────────────── */}
      <AnimatePresence>
        {showFlipRitual && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="fixed inset-0 z-[60] flex items-center justify-center"
            style={{ background: "rgba(250,246,239,0.97)", backdropFilter: "blur(6px)" }}
            role="status"
            aria-live="polite"
          >
            <div className="text-center max-w-sm w-full px-6 flex flex-col items-center">
              <motion.div
                animate={
                  reduceMotion ? {} :
                  flipPhase === "ejecting" ? { y: [0, -36], scale: [1, 1.04] } :
                  flipPhase === "flipped" ? { rotateY: 180, scale: 1.04 } :
                  flipPhase === "inserting" ? { y: [-36, 0], rotateY: 180, scale: [1.04, 1] } :
                  { rotateY: 180 }
                }
                transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                style={{ perspective: 900, transformStyle: "preserve-3d" }}
                className="w-full"
              >
                <CassetteObject
                  side={flipPhase === "ejecting" ? "A" : "B"}
                  isPlaying={false}
                  title={tapeTitle}
                  recipientName={recipientName}
                  senderName={tape.senderName}
                  style={(tape.style ?? "cream") as TapeColorKey}
                  showFlipButton={false}
                  progress={0}
                  cassetteState="flipping"
                />
              </motion.div>

              <motion.p
                key={flipPhase}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-7 inline-flex items-center gap-2 rounded-full border border-hairline bg-warm-white px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft"
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: accentColor }} aria-hidden="true" />
                {flipPhase === "ejecting" && "Ejecting Side A"}
                {flipPhase === "flipped" && "Flipping to Side B"}
                {flipPhase === "inserting" && "Seating Side B"}
                {flipPhase === "done" && "Ready for Side B"}
              </motion.p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── END OF TAPE ─────────────────────────────────────────────────── */}
      <TapeMomentSheet
        open={tapeDone}
        kicker="That's the whole tape"
        title={`${tape.senderName} made this for you.`}
        body={isPreview ? "This is what your listener will see at the end." : "Every song was picked with you in mind. Want to send one back?"}
        art={<HeartStamp accentColor={accentColor} />}
        primary={
          isPreview
            ? { label: "Listen again", onClick: () => { setTapeDone(false); playAt(0); } }
            : { label: `Make one back for ${tape.senderName}`, href: makeOneBackHref, onClick: () => trackMakeOneBack("end_of_tape") }
        }
        secondary={
          isPreview
            ? { label: "Close", onClick: () => setTapeDone(false) }
            : { label: "Listen again", onClick: () => { setTapeDone(false); playAt(0); } }
        }
        onDismiss={() => setTapeDone(false)}
        reduceMotion={reduceMotion}
      />

    </div>
  );
}

function MetaPill({ children }: { children: React.ReactNode }) {
  return (
    <li className="inline-flex items-center rounded-full border border-hairline-mid bg-warm-white/80 px-3 py-1 font-mono text-[11px] font-medium text-ink-soft">
      {children}
    </li>
  );
}

function HeartStamp({ accentColor }: { accentColor: string }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-[72px] w-[72px] items-center justify-center rounded-md bg-warm-white"
      style={{ boxShadow: `0 0 0 1.5px #FFFDF8, 0 0 0 3px ${accentColor}, 0 4px 14px rgba(80,40,0,0.12)`, transform: "rotate(-4deg)" }}
    >
      <svg width="34" height="34" viewBox="0 0 24 24" fill={accentColor}>
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.1 4.3 2.4.7-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
      </svg>
    </div>
  );
}
