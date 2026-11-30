export type WordState = 'upcoming' | 'active' | 'confirmed' | 'unclear' | 'mismatch';

export interface LyricWord {
  id: string;
  text: string;
  state: WordState;
  hint?: string;
}

export interface LyricLine {
  id: string;
  words: LyricWord[];
}

export interface SongSection {
  id: string;
  type:
    | 'verse'
    | 'pre-chorus'
    | 'chorus'
    | 'bridge'
    | 'final-chorus'
    | 'intro'
    | 'outro';
  label: string;
  lines: string[];
}

export type GenreId = 'pop' | 'jazz' | 'rnb' | 'rock' | 'classical' | 'hiphop' | 'country' | 'soul';

export interface Song {
  id: string;
  soundRoomProjectId?: string;
  soundRoomTrackId?: string;
  title: string;
  lyrics: string;
  sections: SongSection[];
  writingNote?: string;
  genre: GenreId;
  bpm?: number;
  createdAt: number;
  updatedAt: number;
}

export interface SessionInsight {
  /** False when no transcription was available; zero is not a measured score. */
  analysisAvailable?: boolean;
  textAccuracy: number;
  pronunciationClarity: number;
  timingConsistency: 'low' | 'medium' | 'high';
  topToFix: { word: string; reason: string }[];
}

export interface Session {
  id: string;
  soundRoomProjectId?: string;
  songId?: string;
  genre?: GenreId;
  bpm?: number;
  title: string;
  duration: number;
  date: number;
  recordingUri?: string;
  /** For web captures, session.id is the durable audio key. The blob URI is document-local. */
  recordingStorage?: 'indexeddb';
  /** Cue positions in seconds of recorded audio (pause time excluded). */
  markers?: number[];
  tags: string[];
  favorite: boolean;
  insights: SessionInsight;
  lyrics: string;
  transcript?: string;
  analysis?: {
    provider: 'apple-speech' | 'android-speech' | 'browser-speech' | 'openai';
    language: string;
    analysedAt: number;
    comparison: import('../shared/lyric-match').LyricMatch;
  };
}

export type SignalQuality = 'good' | 'ok' | 'poor';
export type FeedbackIntensity = 'low' | 'medium' | 'high';
export type LiveMode = 'stability' | 'speed';
export type NarrationVoice = 'female' | 'male';
export type LyricsFollowSpeed = 'slow' | 'normal' | 'fast';

export interface UserSettings {
  language: string;
  accentGoal: string;
  feedbackIntensity: FeedbackIntensity;
  liveMode: LiveMode;
  lyricsFollowSpeed: LyricsFollowSpeed;
  countIn: 0 | 2 | 4;
  narrationVoice: NarrationVoice;
  metronomeEnabled: boolean;
  /** Explicit opt-in before recordings, lyrics or practice history leave the device for analysis. */
  cloudAnalysisEnabled?: boolean;
  /** Per-beat haptic on the metronome (in addition to the audible click). */
  metronomeHaptics: boolean;
}
