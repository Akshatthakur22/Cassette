import {
  EngineUpdate,
  PlaybackEngine,
  PlaybackListener,
  PlaybackNavigator,
  PlaybackState,
  PlaybackTrack,
  TrackEndListener,
} from "./types";
import { VoiceEngine } from "./VoiceEngine";
import { YouTubeEngine } from "./YouTubeEngine";
import { AudioAssetEngine } from "./AudioAssetEngine";
import { updateMediaSession } from "./MediaSessionManager";

const initialPlaybackState: PlaybackState = {
  currentTrack: null,
  queue: [],
  queueIndex: 0,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  side: "A",
  isBuffering: false,
  needsInteraction: false,
  lastFailedTitle: null,
};

/**
 * Single owner of audio playback. The UI decides *which* track should play
 * (via playTrack or a registered navigator); this class makes it play and
 * reports back when a track ends or fails.
 */
export class PlaybackController {
  private state: PlaybackState = { ...initialPlaybackState };
  private engine: PlaybackEngine | null = null;
  private currentProvider: string | null = null;
  private listeners: Set<PlaybackListener> = new Set();
  private trackEndListeners: Set<TrackEndListener> = new Set();
  private navigator: PlaybackNavigator | null = null;
  private containerId: string = "yt-player-cassette";
  /** Bumped on every playTrack/pause/reset so stale async loads can bail out. */
  private loadToken = 0;
  /** Track id the current engine has loaded and can resume without reloading. */
  private loadedTrackId: string | null = null;

  public setContainerId(id: string) {
    this.containerId = id;
  }

  public subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Called once per finished or failed track. */
  public onTrackEnd(listener: TrackEndListener): () => void {
    this.trackEndListeners.add(listener);
    return () => {
      this.trackEndListeners.delete(listener);
    };
  }

  /** Lets the tape view own next/previous (side gating, end of tape). */
  public setNavigator(navigator: PlaybackNavigator | null): void {
    this.navigator = navigator;
  }

  public getState(): PlaybackState {
    return this.state;
  }

  /** Point at a track without playing it (e.g. initial render). */
  public setQueue(queue: PlaybackTrack[], startIndex = 0): void {
    const index = Math.max(0, Math.min(startIndex, queue.length - 1));
    const track = queue[index] || null;
    const trackChanged = track?.id !== this.state.currentTrack?.id;
    this.state = {
      ...this.state,
      queue,
      queueIndex: index,
      currentTrack: track,
      side: track?.side || "A",
      ...(trackChanged ? { currentTime: 0, duration: track?.durationSec || 0 } : {}),
    };
    this.emit();
  }

  public async playTrack(track: PlaybackTrack, queue?: PlaybackTrack[]): Promise<void> {
    const token = ++this.loadToken;
    const newQueue = queue || this.state.queue;
    const queueIndex = newQueue.findIndex((t) => t.id === track.id);

    // Switching provider needs a different engine.
    if (this.engine && this.currentProvider !== track.provider) {
      this.engine.destroy();
      this.engine = null;
    }
    if (!this.engine) {
      if (track.provider === "voice") {
        this.engine = new VoiceEngine();
      } else if (track.provider === "media_asset") {
        this.engine = new AudioAssetEngine();
      } else {
        this.engine = new YouTubeEngine(this.containerId);
      }
      this.currentProvider = track.provider;
      this.engine.onStateChange(this.handleEngineUpdate);
    }
    const engine = this.engine;
    this.loadedTrackId = null;

    this.state = {
      ...this.state,
      currentTrack: track,
      queue: newQueue,
      queueIndex: queueIndex >= 0 ? queueIndex : this.state.queueIndex,
      side: track.side,
      currentTime: 0,
      duration: track.durationSec || 0,
      isPlaying: false,
      isBuffering: true,
      needsInteraction: false,
    };
    this.emit();

    try {
      await engine.load(track);
      if (token !== this.loadToken || engine !== this.engine) return; // superseded
      this.loadedTrackId = track.id;
      await engine.play();
      // isPlaying is set by the engine's own "playing" event, so a blocked
      // autoplay doesn't show a spinning tape with no sound.
    } catch (err) {
      if (token !== this.loadToken) return;
      console.error("[PlaybackController] Could not play track:", track.title, err);
      this.state = { ...this.state, isPlaying: false, isBuffering: false };
      this.emit();
      this.notifyTrackEnd(track, "error", String(err));
    }
  }

  /** Resume the current track, or start it if it isn't loaded yet. */
  public async play(): Promise<void> {
    const track = this.state.currentTrack ?? this.state.queue[this.state.queueIndex];
    if (!track) return;

    if (this.engine && this.loadedTrackId === track.id) {
      this.state = { ...this.state, needsInteraction: false };
      await this.engine.play();
      return;
    }
    await this.playTrack(track);
  }

  public async pause(): Promise<void> {
    // Cancel any load still in flight so it doesn't start playing later.
    this.loadToken++;
    if (this.engine) {
      await this.engine.pause();
    }
    this.state = { ...this.state, isPlaying: false, isBuffering: false };
    this.emit();
    updateMediaSession(this.state);
  }

  public async seek(seconds: number): Promise<void> {
    if (this.engine) {
      await this.engine.seek(seconds);
    }
    this.state = { ...this.state, currentTime: seconds };
    this.emit();
    updateMediaSession(this.state);
  }

  public async next(): Promise<void> {
    if (this.navigator) {
      this.navigator.next();
      return;
    }
    const { queue, queueIndex } = this.state;
    if (queueIndex + 1 < queue.length) {
      await this.playTrack(queue[queueIndex + 1], queue);
    } else {
      await this.pause();
    }
  }

  public async previous(): Promise<void> {
    if (this.state.currentTime > 3) {
      await this.seek(0);
      return;
    }
    if (this.navigator) {
      this.navigator.previous();
      return;
    }
    const { queue, queueIndex } = this.state;
    if (queue.length === 0) return;
    await this.playTrack(queue[Math.max(0, queueIndex - 1)], queue);
  }

  /** Stop everything and forget the tape (when the player unmounts). */
  public reset(): void {
    this.loadToken++;
    if (this.engine) {
      this.engine.destroy();
      this.engine = null;
    }
    this.currentProvider = null;
    this.loadedTrackId = null;
    this.navigator = null;
    this.state = { ...initialPlaybackState };
    this.emit();
  }

  public clearFailureNotice(): void {
    if (this.state.lastFailedTitle === null) return;
    this.state = { ...this.state, lastFailedTitle: null };
    this.emit();
  }

  private handleEngineUpdate = (update: EngineUpdate) => {
    const { ended, failed, ...partial } = update;
    this.state = { ...this.state, ...partial };
    this.emit();
    updateMediaSession(this.state);

    const track = this.state.currentTrack;
    if (!track) return;
    if (failed) {
      this.notifyTrackEnd(track, "error", failed);
    } else if (ended) {
      this.notifyTrackEnd(track, "ended");
    }
  };

  private notifyTrackEnd(track: PlaybackTrack, reason: "ended" | "error", error?: string) {
    if (reason === "error") {
      this.state = { ...this.state, lastFailedTitle: track.title };
      this.emit();
    }
    if (this.trackEndListeners.size === 0) {
      // No UI attached: keep going on our own.
      void this.next();
      return;
    }
    this.trackEndListeners.forEach((l) => l({ track, reason, error }));
  }

  private emit() {
    this.listeners.forEach((l) => l(this.state));
  }
}

export const playbackController = new PlaybackController();
