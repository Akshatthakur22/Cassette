import { EngineUpdate, PlaybackEngine, PlaybackTrack } from "./types";

// YouTube player error codes: 2 bad id, 5 HTML5 error, 100 removed/private,
// 101/150 embedding disabled by the owner.
const API_LOAD_TIMEOUT_MS = 10000;
const PLAY_START_TIMEOUT_MS = 5000;

declare global {
  interface Window {
    YT?: {
      Player: new (containerId: string, options: unknown) => Record<string, (...args: unknown[]) => unknown>;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export class YouTubeEngine implements PlaybackEngine {
  private player: Record<string, (...args: unknown[]) => unknown> | null = null;
  private containerId: string;
  private stateChangeCb: ((update: EngineUpdate) => void) | null = null;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private isDestroyed = false;
  private currentTrack: PlaybackTrack | null = null;
  private isPlayerReady = false;
  private initPromise: Promise<void> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(containerId: string = "yt-player-cassette") {
    this.containerId = containerId;
  }

  onStateChange(cb: (update: EngineUpdate) => void): void {
    this.stateChangeCb = cb;
  }

  private emitState(update: EngineUpdate) {
    if (this.stateChangeCb && !this.isDestroyed) {
      this.stateChangeCb(update);
    }
  }

  private clearStartTimer() {
    if (this.startTimer) {
      clearTimeout(this.startTimer);
      this.startTimer = null;
    }
  }

  private ensureApiLoaded(): Promise<void> {
    if (typeof window === "undefined") return Promise.reject("SSR");
    if (window.YT?.Player) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const giveUp = setTimeout(() => {
        clearInterval(timer);
        reject(new Error("YouTube player script did not load (blocked or offline)"));
      }, API_LOAD_TIMEOUT_MS);

      if (!document.getElementById("yt-iframe-script")) {
        const tag = document.createElement("script");
        tag.id = "yt-iframe-script";
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        tag.defer = true;
        document.head.appendChild(tag);
      }

      const prevOnReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevOnReady?.();
        clearTimeout(giveUp);
        clearInterval(timer);
        resolve();
      };

      const timer = setInterval(() => {
        if (window.YT?.Player) {
          clearTimeout(giveUp);
          clearInterval(timer);
          resolve();
        }
      }, 200);
    });
  }

  private startPolling() {
    this.stopPolling();
    this.pollInterval = setInterval(() => {
      if (!this.player || this.isDestroyed) return;
      try {
        const curr = this.player.getCurrentTime?.();
        const currentTime = typeof curr === "number" ? curr : 0;
        const dur = this.player.getDuration?.();
        const duration = typeof dur === "number" && dur > 0 ? Math.round(dur) : this.currentTrack?.durationSec || 0;
        this.emitState({ currentTime, duration });
      } catch (e) {
        console.debug("[YouTubeEngine] Error polling current time:", e);
      }
    }, 500);
  }

  private stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  private initPlayer(videoId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === "undefined") return reject("SSR");

      const el = document.getElementById(this.containerId);
      if (!el) {
        return reject(new Error(`YouTube container #${this.containerId} not found`));
      }

      if (!window.YT?.Player) {
        return reject("YouTube API Player not ready");
      }

      try {
        this.player = new window.YT.Player(this.containerId, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            fs: 0,
            iv_load_policy: 3,
          },
          events: {
            onReady: (event: { target: Record<string, (...args: unknown[]) => unknown> }) => {
              this.isPlayerReady = true;
              try {
                event.target.setVolume?.(100);
                event.target.unMute?.();
                const dur = event.target.getDuration?.();
                if (typeof dur === "number" && dur > 0) {
                  this.emitState({ duration: Math.round(dur) });
                }
              } catch (e) {
                console.warn("[YouTubeEngine] onReady volume error:", e);
              }
              resolve();
            },
            onStateChange: (event: { target: Record<string, (...args: unknown[]) => unknown>; data: number }) => {
              // YT.PlayerState: UNSTARTED (-1), ENDED (0), PLAYING (1), PAUSED (2), BUFFERING (3), CUED (5)
              if (event.data === 1) { // PLAYING
                this.clearStartTimer();
                this.emitState({ isPlaying: true, isBuffering: false, needsInteraction: false });
                this.startPolling();
                const dur = event.target.getDuration?.();
                if (typeof dur === "number" && dur > 0) {
                  this.emitState({ duration: Math.round(dur) });
                }
              } else if (event.data === 2) { // PAUSED
                this.emitState({ isPlaying: false, isBuffering: false });
                this.stopPolling();
              } else if (event.data === 0) { // ENDED
                this.stopPolling();
                this.emitState({ isPlaying: false, isBuffering: false, ended: true });
              } else if (event.data === 3) { // BUFFERING
                this.emitState({ isBuffering: true });
              }
            },
            onError: (event: { data: number }) => {
              const failedId = this.currentTrack?.providerTrackId ?? videoId;
              console.warn(`[YouTubeEngine] YouTube error (${event.data}) for videoId:`, failedId);
              this.clearStartTimer();
              this.stopPolling();
              this.emitState({ isPlaying: false, isBuffering: false, failed: `youtube-error-${event.data}` });
            },
          },
        });
      } catch (err) {
        console.error("[YouTubeEngine] Player instantiation failed:", err);
        reject(err);
      }
    });
  }

  async load(track: PlaybackTrack): Promise<void> {
    this.currentTrack = track;
    this.emitState({
      currentTime: 0,
      duration: track.durationSec || 0,
      isPlaying: false,
      isBuffering: false,
    });

    if (!track.providerTrackId) {
      throw new Error("Track has no YouTube video id");
    }

    await this.ensureApiLoaded();
    if (this.isDestroyed) return;

    // Create the player once; later loads reuse it. Concurrent loads wait for
    // the same initialisation instead of racing a half-ready player.
    if (!this.initPromise) {
      this.initPromise = this.initPlayer(track.providerTrackId).catch((err) => {
        this.initPromise = null;
        this.player = null;
        throw err;
      });
      await this.initPromise;
      return;
    }
    await this.initPromise;
    if (this.isDestroyed || this.currentTrack !== track) return;
    // play() calls loadVideoById for the current track, which replaces
    // whatever was loaded before.
  }

  async play(): Promise<void> {
    if (!this.player || !this.isPlayerReady) return;
    const track = this.currentTrack;
    try {
      this.player.unMute?.();
      this.player.setVolume?.(100);
      const loadedId = (this.player.getVideoData?.() as { video_id?: string } | undefined)?.video_id;
      const state = this.player.getPlayerState?.();
      if (track && (loadedId !== track.providerTrackId || state === 0)) {
        // Different video (or the last one finished): load and start it.
        this.player.loadVideoById?.(track.providerTrackId);
      } else {
        this.player.playVideo?.();
      }
    } catch (err) {
      console.error("[YouTubeEngine] playVideo failed:", err);
    }

    // Mobile browsers often refuse to start an embedded player from a script.
    // If it hasn't started shortly, ask the user to tap the video itself.
    this.clearStartTimer();
    this.startTimer = setTimeout(() => {
      if (this.isDestroyed || !this.player) return;
      const state = this.player.getPlayerState?.();
      if (state !== 1 && state !== 3) {
        this.emitState({ isBuffering: false, isPlaying: false, needsInteraction: true });
      }
    }, PLAY_START_TIMEOUT_MS);
  }

  async pause(): Promise<void> {
    this.clearStartTimer();
    if (!this.player) return;
    try {
      this.player.pauseVideo?.();
    } catch (err) {
      console.error("[YouTubeEngine] pauseVideo failed:", err);
    }
  }

  async seek(seconds: number): Promise<void> {
    if (!this.player) return;
    try {
      this.player.seekTo?.(seconds, true);
      this.emitState({ currentTime: seconds });
    } catch (err) {
      console.error("[YouTubeEngine] seekTo failed:", err);
    }
  }

  destroy(): void {
    this.isDestroyed = true;
    this.clearStartTimer();
    this.stopPolling();
    if (this.player) {
      try {
        this.player.destroy?.();
      } catch (e) {
        console.warn("[YouTubeEngine] Destroy error:", e);
      }
      this.player = null;
    }
    this.stateChangeCb = null;
    this.isPlayerReady = false;
    this.initPromise = null;
  }
}
