export type TutorVoiceName = "Kore" | "Puck" | "Aoede" | "Charon";

export type LessonLevel = "Básico" | "Intermedio" | "Avanzado";

export type VisualSourceMode = "off" | "camera" | "screen";

export type TutorAvatarState =
  | "idle"
  | "connecting"
  | "listening"
  | "observing"
  | "thinking"
  | "speaking"
  | "paused";

export interface TutorPersona {
  id: string;
  name: string;
  role: string;
  defaultVoice: TutorVoiceName;
  styleDescription: string;
  systemStyle: string;
  avatarModelUrl?: string;
  avatarImageUrl?: string;
  accentColor: string;
  suggestedTopics: string[];
}

export interface LessonConfig {
  topic: string;
  level: LessonLevel;
  language: string;
  voiceName: TutorVoiceName;
  personaId: string;
}

export interface LipSyncAudio {
  stream: MediaStream;
  audioContext: AudioContext;
}

export interface TranscriptMessage {
  id: string;
  speaker: "user" | "tutor" | "system";
  text: string;
  timestamp: number;
  isFinal: boolean;
  snapshotDataUrl?: string;
}
