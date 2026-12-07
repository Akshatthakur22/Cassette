/**
 * AudioAssetEngine - Plays processed MP3 files from Cloudflare R2
 * Extends PlaybackEngine interface for HTML5 audio playback
 *
 * Used for tracks with provider="media_asset" (converted from YouTube to MP3)
 * Handles:
 * - Fetching signed/public URLs from API
 * - HTML5 audio playback with state tracking
 * - Background playback support
 * - MediaSession API integration
 */

import { EngineUpdate, PlaybackEngine, PlaybackTrack } from "./types";

export class AudioAssetEngine implements PlaybackEngine {
  private audio: HTMLAudioElement | null = null;
  private stateChangeCb: ((update: EngineUpdate) => void) | null = null;
  private isDestroyed = false;
  private currentTrack: PlaybackTrack | null = null;
  private mediaAssetId: string | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.audio = new Audio();
      this.attachListeners();
    }
  }

  private attachListeners() {
    if (!this.audio) return;

    this.audio.addEventListener("timeupdate", this.handleTimeUpdate);
    this.audio.addEventListener("durationchange", this.handleDurationChange);
    this.audio.addEventListener("ended", this.handleEnded);
    this.audio.addEventListener("waiting", this.handleWaiting);
    this.audio.addEventListener("playing", this.handlePlaying);
    this.audio.addEventListener("pause", this.handlePause);
    this.audio.addEventListener("error", this.handleError);
  }

  private removeListeners() {
    if (!this.audio) return;

    this.audio.removeEventListener("timeupdate", this.handleTimeUpdate);
    this.audio.removeEventListener("durationchange", this.handleDurationChange);
    this.audio.removeEventListener("ended", this.handleEnded);
    this.audio.removeEventListener("waiting", this.handleWaiting);
    this.audio.removeEventListener("playing", this.handlePlaying);
    this.audio.removeEventListener("pause", this.handlePause);
    this.audio.removeEventListener("error", this.handleError);
  }

  private handleTimeUpdate = () => {
    if (!this.audio) return;
    this.emitState({
      currentTime: this.audio.currentTime || 0,
    });
  };

  private handleDurationChange = () => {
    if (!this.audio) return;
    const dur = this.audio.duration;
    if (dur && !isNaN(dur) && isFinite(dur) && dur > 0) {
      this.emitState({ duration: Math.round(dur) });
    }
  };

  private handleEnded = () => {
    this.emitState({ isPlaying: false, isBuffering: false, ended: true });
  };

  private handleWaiting = () => {
    this.emitState({ isBuffering: true });
  };

  private handlePlaying = () => {
    this.emitState({ isPlaying: true, isBuffering: false });
  };

  private handlePause = () => {
    this.emitState({ isPlaying: false });
  };

  private handleError = (e: Event) => {
    const audio = this.audio;
    let errorMessage = "playback error";

    if (audio?.error) {
      switch (audio.error.code) {
        case 1:
          errorMessage = "loading aborted";
          break;
        case 2:
          errorMessage = "network error";
          break;
        case 3:
          errorMessage = "decoding failed";
          break;
        case 4:
          errorMessage = "unsupported audio format";
          break;
        default:
          errorMessage = `error code ${audio.error.code}`;
      }
    }

    console.error("[AudioAssetEngine] Audio error:", { errorMessage, event: e });
    // An error after src was cleared (destroy/next track) is not a real failure.
    if (!this.audio || !this.audio.getAttribute("src")) return;
    this.emitState({ isPlaying: false, isBuffering: false, failed: errorMessage });
  };

  private emitState(update: EngineUpdate) {
    if (this.stateChangeCb && !this.isDestroyed) {
      this.stateChangeCb(update);
    }
  }

  onStateChange(cb: (update: EngineUpdate) => void): void {
    this.stateChangeCb = cb;
  }

  /**
   * Load a media asset track. The tape page only sends READY assets here
   * (others are served as YouTube tracks), so anything else fails fast
   * instead of leaving the listener waiting.
   */
  async load(track: PlaybackTrack): Promise<void> {
    if (!this.audio) return;

    this.currentTrack = track;
    this.mediaAssetId = track.providerTrackId; // For media_asset, this is the mediaAssetId

    const statusResponse = await fetch(`/api/media-assets/${this.mediaAssetId}/status`, {
      cache: "no-store",
    });
    if (!statusResponse.ok) {
      throw new Error(`Status check failed: ${statusResponse.status}`);
    }
    const asset = await statusResponse.json();
    if (this.isDestroyed || this.currentTrack !== track) return;

    if (asset.status !== "READY") {
      throw new Error(asset.error || `Song file is not ready (${String(asset.status).toLowerCase()})`);
    }

    this.audio.src = `/api/media-assets/${this.mediaAssetId}/stream`;
    this.audio.load();
    this.emitState({
      currentTime: 0,
      duration: track.durationSec ?? 0,
      isPlaying: false,
      isBuffering: true,
    });
  }

  /**
   * Start playback
   * Supports background playback via MediaSession API
   */
  async play(): Promise<void> {
    if (!this.audio) return;

    try {
      await this.audio.play();

      // Update MediaSession API for background playback
      if ("mediaSession" in navigator) {
        navigator.mediaSession.playbackState = "playing";
      }
    } catch (err) {
      console.error("[AudioAssetEngine] Play error:", err);
      // NotAllowedError = autoplay blocked: the user can press play again.
      // AbortError = interrupted by a newer load. Anything else is a real failure.
      const name = (err as DOMException)?.name;
      if (name === "NotAllowedError") {
        this.emitState({ isPlaying: false, isBuffering: false, needsInteraction: true });
      } else if (name !== "AbortError") {
        this.emitState({ isPlaying: false, isBuffering: false, failed: String(err) });
      }
    }
  }

  /**
   * Pause playback
   */
  async pause(): Promise<void> {
    if (!this.audio) return;

    this.audio.pause();

    // Update MediaSession API
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "paused";
    }
  }

  /**
   * Seek to specific time
   */
  async seek(seconds: number): Promise<void> {
    if (!this.audio) return;

    try {
      this.audio.currentTime = seconds;
      this.emitState({ currentTime: seconds });
    } catch (err) {
      console.error("[AudioAssetEngine] Seek error:", err);
    }
  }

  /**
   * Cleanup resources
   */
  destroy(): void {
    this.isDestroyed = true;

    if (this.audio) {
      this.pause();
      this.removeListeners();
      this.audio.src = "";
      this.audio = null;
    }

    this.stateChangeCb = null;
    this.currentTrack = null;
    this.mediaAssetId = null;

    // Update MediaSession API
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "none";
    }
  }
}
