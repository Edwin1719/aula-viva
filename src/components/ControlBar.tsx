import React from "react";
import {
  Camera,
  Loader2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Pause,
  PhoneOff,
  Play,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import type { VisualSourceMode } from "../types/tutor";

interface ControlBarProps {
  isConnected: boolean;
  isConnecting: boolean;
  isMuted: boolean;
  isAudioPaused: boolean;
  visualMode: VisualSourceMode;
  canSwitchCamera: boolean;
  micLevel: number;
  sessionSeconds: number;
  onStartStop: () => void;
  onToggleMute: () => void;
  onToggleAudioPause: () => void;
  onSelectVisualMode: (mode: VisualSourceMode) => void;
  onSwitchCamera: () => void;
  onCaptureSnapshot: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const ControlBar: React.FC<ControlBarProps> = ({
  isConnected,
  isConnecting,
  isMuted,
  isAudioPaused,
  visualMode,
  canSwitchCamera,
  micLevel,
  sessionSeconds,
  onStartStop,
  onToggleMute,
  onToggleAudioPause,
  onSelectVisualMode,
  onSwitchCamera,
  onCaptureSnapshot,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-3">
      {/* Left: Session Duration & Mic Input Meter */}
      <div className="hidden md:flex items-center gap-4 min-w-[140px]">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              isConnected
                ? "bg-emerald-400"
                : isConnecting
                  ? "bg-sky-400"
                  : "bg-slate-600"
            }`}
          />
          <span className="font-mono tabular-nums">
            {isConnected
              ? formatDuration(sessionSeconds)
              : isConnecting
                ? "Conectando"
                : "En espera"}
          </span>
        </div>

        {isConnected && !isMuted && (
          <div
            className="flex h-3 w-14 items-center gap-0.5"
            aria-label="Nivel de micrófono"
          >
            {[0.15, 0.35, 0.55, 0.75, 0.9].map((threshold, idx) => (
              <span
                key={idx}
                className={`h-2.5 w-1.5 rounded-sm transition-colors duration-75 ${
                  micLevel >= threshold ? "bg-emerald-400" : "bg-slate-700"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Center: Media & Class Controls */}
      <div className="flex flex-1 flex-wrap items-center justify-center gap-2.5">
        {/* Mic Control */}
        <button
          type="button"
          onClick={onToggleMute}
          disabled={!isConnected}
          className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-45 ${
            isMuted
              ? "border-red-500/50 bg-red-500/15 text-red-200 hover:bg-red-500/25"
              : "border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800"
          }`}
        >
          {isMuted ? (
            <>
              <MicOff className="h-4 w-4 text-red-400" />
              <span>Mic silenciado</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4 text-emerald-400" />
              <span>Micrófono</span>
            </>
          )}
        </button>

        {/* Camera Control */}
        <button
          type="button"
          onClick={() =>
            onSelectVisualMode(visualMode === "camera" ? "off" : "camera")
          }
          className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
            visualMode === "camera"
              ? "border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
              : "border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800"
          }`}
        >
          {visualMode === "camera" ? (
            <>
              <Video className="h-4 w-4 text-sky-400" />
              <span>Cámara activa</span>
            </>
          ) : (
            <>
              <VideoOff className="h-4 w-4 text-slate-400" />
              <span>Cámara</span>
            </>
          )}
        </button>

        {/* Switch Camera if multiple devices exist */}
        {visualMode === "camera" && canSwitchCamera && (
          <button
            type="button"
            onClick={onSwitchCamera}
            title="Cambiar cámara"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cambiar</span>
          </button>
        )}

        {/* Screen Share Control */}
        <button
          type="button"
          onClick={() =>
            onSelectVisualMode(visualMode === "screen" ? "off" : "screen")
          }
          className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
            visualMode === "screen"
              ? "border-sky-500/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
              : "border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800"
          }`}
        >
          {visualMode === "screen" ? (
            <>
              <MonitorOff className="h-4 w-4 text-sky-400" />
              <span>Dejar pantalla</span>
            </>
          ) : (
            <>
              <MonitorUp className="h-4 w-4 text-slate-400" />
              <span>Compartir pantalla</span>
            </>
          )}
        </button>

        {/* HD Snapshot */}
        {visualMode !== "off" && isConnected && (
          <button
            type="button"
            onClick={onCaptureSnapshot}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors hover:border-sky-500/60 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Camera className="h-4 w-4 text-sky-400" />
            <span>Instantánea HD</span>
          </button>
        )}

        {/* Pause / Resume Tutor Audio */}
        <button
          type="button"
          onClick={onToggleAudioPause}
          disabled={!isConnected}
          className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-45 ${
            isAudioPaused
              ? "border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              : "border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800"
          }`}
        >
          {isAudioPaused ? (
            <>
              <Play className="h-4 w-4 text-amber-300" />
              <span>Reanudar audio</span>
            </>
          ) : (
            <>
              <Pause className="h-4 w-4 text-slate-400" />
              <span>Pausar audio</span>
            </>
          )}
        </button>
      </div>

      {/* Right: Start / End Call CTA */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onStartStop}
          disabled={isConnecting}
          className={`inline-flex h-10 items-center gap-2 rounded-lg px-5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 ${
            isConnected
              ? "bg-red-600 hover:bg-red-500"
              : "bg-sky-600 hover:bg-sky-500"
          }`}
        >
          {isConnecting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Conectando...</span>
            </>
          ) : isConnected ? (
            <>
              <PhoneOff className="h-4 w-4" />
              <span>Finalizar clase</span>
            </>
          ) : (
            <>
              <Volume2 className="h-4 w-4" />
              <span>Iniciar clase</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
