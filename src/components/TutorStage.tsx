import React, { lazy, Suspense, useMemo, useState } from "react";
import {
  AudioLines,
  BookOpen,
  BrainCircuit,
  Camera,
  Captions,
  CaptionsOff,
  Ear,
  Loader2,
  Maximize2,
  Minimize2,
  MonitorUp,
  PauseCircle,
  ScanEye,
  Video,
  X,
} from "lucide-react";
import type {
  LessonConfig,
  LipSyncAudio,
  TranscriptMessage,
  TutorAvatarState,
  TutorPersona,
  VisualSourceMode,
} from "../types/tutor";
import { MathMarkdown } from "./MathMarkdown";
import TutorAvatarImage from "./TutorAvatarImage";
import { getPersonaInitials } from "../utils/persona";

const TutorAvatar3D = lazy(() => import("./TutorAvatar3D"));

interface TutorStageProps {
  persona: TutorPersona;
  config: LessonConfig;
  avatarState: TutorAvatarState;
  outputLevel: number;
  outputBars: number[];
  micLevel: number;
  isConnected: boolean;
  visualMode: VisualSourceMode;
  mediaStreamVersion: number;
  liveCaption: { speaker: "user" | "tutor"; text: string } | null;
  transcript: TranscriptMessage[];
  lipSyncAudio: LipSyncAudio | null;
  attachPreviewStream: (el: HTMLVideoElement | null) => void;
  onSelectVisualMode: (mode: VisualSourceMode) => void;
  onCaptureSnapshot: () => void;
}

const STATE_META: Record<
  TutorAvatarState,
  {
    label: string;
    colorClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  idle: {
    label: "Listo para clase",
    colorClass: "text-slate-300",
    Icon: BookOpen,
  },
  connecting: {
    label: "Conectando sesión",
    colorClass: "text-sky-300",
    Icon: Loader2,
  },
  listening: {
    label: "Escuchando",
    colorClass: "text-emerald-300",
    Icon: Ear,
  },
  observing: {
    label: "Observando entorno",
    colorClass: "text-sky-300",
    Icon: ScanEye,
  },
  thinking: {
    label: "Analizando respuesta",
    colorClass: "text-amber-300",
    Icon: BrainCircuit,
  },
  speaking: {
    label: "Explicando",
    colorClass: "text-sky-200",
    Icon: AudioLines,
  },
  paused: {
    label: "Audio en pausa",
    colorClass: "text-amber-300",
    Icon: PauseCircle,
  },
};

function extractBoardContent(text: string): string | null {
  const codeMatches = text.match(/```[\s\S]*?```/g);
  const mathBlockMatches = text.match(/\$\$[\s\S]+?\$\$/g);
  const inlineMathMatches = text.match(/\$[^$\n]+\$/g);

  const pieces: string[] = [];
  if (mathBlockMatches) {
    pieces.push(...mathBlockMatches.slice(-2));
  } else if (inlineMathMatches && inlineMathMatches.length > 0) {
    pieces.push(inlineMathMatches.slice(-3).join("   "));
  }
  if (codeMatches) {
    pieces.push(codeMatches[codeMatches.length - 1]);
  }
  return pieces.length > 0 ? pieces.join("\n\n") : null;
}

export const TutorStage: React.FC<TutorStageProps> = ({
  persona,
  config,
  avatarState,
  outputLevel,
  outputBars,
  micLevel,
  isConnected,
  visualMode,
  mediaStreamVersion,
  liveCaption,
  transcript,
  lipSyncAudio,
  attachPreviewStream,
  onSelectVisualMode,
  onCaptureSnapshot,
}) => {
  const [showCaptions, setShowCaptions] = useState(true);
  const [isSwapped, setIsSwapped] = useState(false);
  const [boardDismissedId, setBoardDismissedId] = useState<string | null>(null);

  const effectiveSwap = isSwapped && visualMode !== "off";
  const stateInfo = STATE_META[avatarState];
  const StateIcon = stateInfo.Icon;

  const dynamicStateLabel =
    avatarState === "observing"
      ? visualMode === "screen"
        ? "Observando pantalla"
        : "Observando cámara"
      : stateInfo.label;

  const renderAvatar = (compact: boolean, fallback: React.ReactNode) => {
    if (persona.avatarImageUrl && !persona.avatarModelUrl) {
      return (
        <TutorAvatarImage
          persona={persona}
          avatarState={avatarState}
          outputLevel={outputLevel}
          micLevel={micLevel}
          compact={compact}
        />
      );
    }

    return (
      <Suspense fallback={fallback}>
        <TutorAvatar3D
          persona={persona}
          avatarState={avatarState}
          lipSyncAudio={lipSyncAudio}
          fallbackLevel={outputLevel}
        />
      </Suspense>
    );
  };

  const activeBoard = useMemo(() => {
    for (let i = transcript.length - 1; i >= 0; i--) {
      const msg = transcript[i];
      if (msg.speaker === "tutor") {
        const extracted = extractBoardContent(msg.text);
        if (extracted) {
          return { id: msg.id, content: extracted };
        }
        break;
      }
    }
    return null;
  }, [transcript]);

  const showBoard =
    isConnected && activeBoard !== null && boardDismissedId !== activeBoard.id;

  // Clean compositor-only acoustic presence rings (no uncanny facial distortion)
  const outerRingScale =
    avatarState === "speaking"
      ? 1 + outputLevel * 0.08
      : avatarState === "listening"
        ? 1 + micLevel * 0.05
        : 1;
  const outerRingOpacity =
    avatarState === "speaking"
      ? 0.28 + outputLevel * 0.55
      : avatarState === "listening" && micLevel > 0.05
        ? 0.22 + micLevel * 0.4
        : 0.12;

  const renderTutorVisual = (compact: boolean) => (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-slate-900 via-[#0d1528] to-slate-950 p-5">
      {/* Subtle studio ambient radial glow synced to audio level */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: outerRingOpacity * 0.55,
          background: `radial-gradient(circle at 50% 44%, ${persona.accentColor}38 0%, rgba(15, 23, 42, 0) 68%)`,
        }}
      />

      {/* Optical scan sweep when observing camera/screen */}
      {avatarState === "observing" && !compact && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-scan-sweep h-24 w-full bg-gradient-to-b from-transparent via-sky-400/12 to-transparent" />
        </div>
      )}

      {/* Top identity & live state bar */}
      {!compact && (
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-200">
              <span className="font-display text-base font-semibold tracking-tight text-white">
                {persona.name}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-300">{persona.role}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{config.topic || "Tutoría general"}</span>
              <span aria-hidden="true">·</span>
              <span>Nivel {config.level}</span>
              <span aria-hidden="true">·</span>
              <span>Voz {config.voiceName}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium backdrop-blur-sm ${stateInfo.colorClass}`}
            >
              <StateIcon
                className={`h-3.5 w-3.5 shrink-0 ${
                  avatarState === "connecting" ? "animate-spin" : ""
                }`}
              />
              <span className="whitespace-nowrap">{dynamicStateLabel}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              title={
                showCaptions ? "Ocultar subtítulos" : "Mostrar subtítulos"
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/90 text-slate-300 backdrop-blur-sm transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {showCaptions ? (
                <Captions className="h-4 w-4" />
              ) : (
                <CaptionsOff className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Center Stage: 3D Avatar + Acoustic Presence + Optional Live Whiteboard */}
      {compact ? (
        <div className="relative h-full w-full overflow-hidden rounded-lg">
          {renderAvatar(
            true,
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950">
              <span
                aria-hidden="true"
                className="flex h-14 w-14 items-center justify-center rounded-full border text-lg font-semibold"
                style={{
                  backgroundColor: `${persona.accentColor}22`,
                  borderColor: `${persona.accentColor}66`,
                  color: persona.accentColor,
                }}
              >
                {getPersonaInitials(persona.name)}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 to-transparent px-3 pb-2 pt-6">
            <span className="text-xs font-medium text-slate-200">
              {persona.name}
            </span>
          </div>
        </div>
      ) : (
        <div
          className={`relative z-10 my-auto flex w-full items-center justify-center gap-6 py-4 ${
            showBoard ? "flex-col xl:flex-row xl:items-stretch" : ""
          }`}
        >
          {/* Studio Portrait with Voice-Reactive Acoustic Ring */}
          <div className="flex flex-col items-center justify-center gap-4">
            <div className="relative flex items-center justify-center">
              {/* Outer audio-reactive halo ring */}
              <div
                className="pointer-events-none absolute -inset-3 rounded-2xl border transition-transform duration-100 ease-out"
                style={{
                  transform: `scale(${outerRingScale})`,
                  opacity: outerRingOpacity,
                  borderColor:
                    avatarState === "listening" && micLevel > 0.05
                      ? "rgba(52, 211, 153, 0.7)"
                      : persona.accentColor,
                }}
              />

              {/* Crisp studio portrait frame (zero uncanny warping) */}
              <div
                className={`relative overflow-hidden rounded-xl border border-slate-700/90 bg-slate-950 shadow-2xl transition-all duration-300 ${
                  showBoard
                    ? "h-52 w-64 sm:h-60 sm:w-72"
                    : "h-64 w-80 sm:h-72 sm:w-96 md:h-80 md:w-[420px]"
                }`}
              >
                {renderAvatar(
                  false,
                  <div className="flex h-full w-full flex-col items-center justify-center bg-slate-900 p-6 text-center">
                    <BookOpen className="mb-3 h-10 w-10 text-sky-400" />
                    <p className="font-display text-lg font-semibold text-white">
                      {persona.name}
                    </p>
                    <p className="text-xs text-slate-400">{persona.role}</p>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/50 via-transparent to-transparent" />
              </div>
            </div>

            {/* Precision 16-bar Voice Amplitude Waveform */}
            <div className="flex h-7 items-end justify-center gap-1.5">
              {outputBars.map((bar, idx) => {
                const heightScale =
                  avatarState === "speaking"
                    ? Math.max(0.16, bar)
                    : avatarState === "listening" && micLevel > 0.05
                      ? Math.max(0.16, micLevel * (0.6 + (idx % 3) * 0.2))
                      : 0.14;
                return (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full transition-transform duration-75 ${
                      avatarState === "speaking"
                        ? "bg-sky-400"
                        : avatarState === "listening" && micLevel > 0.05
                          ? "bg-emerald-400"
                          : "bg-slate-700"
                    }`}
                    style={{
                      height: "24px",
                      transform: `scaleY(${heightScale})`,
                      transformOrigin: "bottom",
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Interactive Live Whiteboard for Equations & Code */}
          {showBoard && activeBoard && (
            <div className="flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950/90 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                <span className="text-xs font-semibold text-sky-400">
                  Pizarra en vivo
                </span>
                <button
                  type="button"
                  onClick={() => setBoardDismissedId(activeBoard.id)}
                  aria-label="Cerrar pizarra"
                  className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="tutor-scroll max-h-64 flex-1 overflow-y-auto p-4 text-sm">
                <MathMarkdown content={activeBoard.content} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Live Synchronized Caption */}
      {!compact && (
        <div className="relative z-10 flex min-h-[44px] items-end justify-center sm:pr-60">
          {showCaptions && liveCaption && isConnected && (
            <div className="max-w-xl rounded-lg border border-slate-800 bg-slate-950/85 px-4 py-2 text-center backdrop-blur-md">
              <span className="mr-2 text-xs font-semibold text-sky-400">
                {liveCaption.speaker === "tutor" ? persona.name : "Tú"}:
              </span>
              <span className="text-xs sm:text-sm leading-relaxed text-slate-100">
                {liveCaption.text}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderUserStream = (isMain: boolean) => (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <video
        key={`${visualMode}-${mediaStreamVersion}`}
        ref={attachPreviewStream}
        autoPlay
        playsInline
        muted
        className={`h-full w-full ${
          visualMode === "screen"
            ? "object-contain bg-slate-950"
            : "object-cover -scale-x-100"
        }`}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/85 to-transparent" />

      <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-slate-700/80 bg-slate-950/80 px-2.5 py-1 text-xs font-medium text-slate-200 backdrop-blur-sm">
        {visualMode === "screen" ? (
          <>
            <MonitorUp className="h-3.5 w-3.5 text-sky-400" />
            <span>Pantalla compartida</span>
          </>
        ) : (
          <>
            <Video className="h-3.5 w-3.5 text-emerald-400" />
            <span>Tu cámara</span>
          </>
        )}
      </div>

      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
        {isConnected && (
          <button
            type="button"
            onClick={onCaptureSnapshot}
            title="Enviar instantánea de alta resolución"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-600/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-sm transition-colors hover:border-sky-500 hover:bg-sky-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Camera className="h-3.5 w-3.5" />
            {isMain && <span>Capturar HD</span>}
          </button>
        )}
        <button
          type="button"
          onClick={() => setIsSwapped((s) => !s)}
          title={
            isSwapped
              ? "Volver al profesor en vista principal"
              : "Ampliar vista"
          }
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-600/80 bg-slate-900/90 text-slate-200 backdrop-blur-sm transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          {isMain ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-full min-h-[400px] w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-lg">
      <div className="relative flex-1 overflow-hidden">
        {effectiveSwap ? renderUserStream(true) : renderTutorVisual(false)}

        {visualMode !== "off" ? (
          <div className="absolute bottom-5 right-5 z-20 aspect-video w-48 sm:w-56 overflow-hidden rounded-lg border border-slate-700/90 bg-slate-950 shadow-2xl">
            {effectiveSwap ? (
              <div className="relative h-full w-full">
                {renderTutorVisual(true)}
                <button
                  type="button"
                  onClick={() => setIsSwapped(false)}
                  title="Ampliar profesor"
                  className="absolute bottom-2 right-2 inline-flex h-7 w-7 items-center justify-center rounded border border-slate-600/80 bg-slate-900/90 text-slate-200 transition-colors hover:bg-slate-800"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              renderUserStream(false)
            )}
          </div>
        ) : (
          <div className="absolute bottom-5 right-5 z-20 hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/85 p-1.5 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => onSelectVisualMode("camera")}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <Video className="h-3.5 w-3.5 text-sky-400" />
              <span>Activar cámara</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectVisualMode("screen")}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <MonitorUp className="h-3.5 w-3.5 text-sky-400" />
              <span>Compartir pantalla</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
