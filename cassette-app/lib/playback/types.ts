export type TrackProvider = "youtube" | "voice" | "media_asset";

export interface PlaybackTrack {
  id: string;                // TapeTrack.id
  provider: TrackProvider;
  providerTrackId: string;   // YouTube video id, or voice file id/url
  title: string;
  artist?: string;
  artworkUrl?: string;
  side: "A" | "B";
  durationSec?: number;
  personalNote?: string;
}

export interface PlaybackState {
  currentTrack: PlaybackTrack | null;
  queue: PlaybackTrack[];
  queueIndex: number;
  isPlaying: boolean;
  currentTime: number;   // seconds
  duration: number;      // seconds
  side: "A" | "B";
  isBuffering: boolean;
  /** The browser blocked programmatic playback; the user has to tap the player. */
  needsInteraction: boolean;
  /** Title of the last track that could not be played, for a short notice. */
  lastFailedTitle: string | null;
}

/**
 * What an engine reports. `ended` and `failed` are one-shot signals that the
 * controller turns into a track-end event instead of storing them in state.
 */
export type EngineUpdate = Partial<PlaybackState> & {
  ended?: boolean;
  failed?: string;
};

export interface PlaybackEngine {
  load(track: PlaybackTrack): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(seconds: number): Promise<void>;
  destroy(): void;
  onStateChange(cb: (update: EngineUpdate) => void): void;
}

export type PlaybackListener = (state: PlaybackState) => void;

export interface TrackEndEvent {
  track: PlaybackTrack;
  reason: "ended" | "error";
  error?: string;
}

export type TrackEndListener = (event: TrackEndEvent) => void;

/** Who decides what "next" and "previous" mean (side A/B rules, end of tape). */
export interface PlaybackNavigator {
  next(): void;
  previous(): void;
}
