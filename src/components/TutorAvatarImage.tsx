import { useState } from "react";
import type { TutorAvatarState, TutorPersona } from "../types/tutor";
import { getPersonaInitials } from "../utils/persona";

interface TutorAvatarImageProps {
  persona: TutorPersona;
  avatarState: TutorAvatarState;
  outputLevel: number;
  micLevel: number;
  compact?: boolean;
  className?: string;
}

export default function TutorAvatarImage({
  persona,
  avatarState,
  outputLevel,
  micLevel,
  compact = false,
  className,
}: TutorAvatarImageProps) {
  const [failed, setFailed] = useState(false);
  const imageUrl = persona.avatarImageUrl;

  const energy =
    avatarState === "speaking"
      ? outputLevel
      : avatarState === "listening"
        ? micLevel * 0.6
        : 0;
  const paused = avatarState === "paused";
  const observing = avatarState === "observing";

  if (!imageUrl || failed) {
    return (
      <div
        className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 ${className ?? ""}`}
      >
        <span
          className="flex h-16 w-16 items-center justify-center rounded-full border text-lg font-semibold"
          style={{
            backgroundColor: `${persona.accentColor}22`,
            borderColor: `${persona.accentColor}66`,
            color: persona.accentColor,
          }}
        >
          {getPersonaInitials(persona.name)}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-slate-950 ${className ?? ""}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: 0.25 + energy * 0.5,
          background: `radial-gradient(circle at 50% 38%, ${persona.accentColor}40 0%, transparent 68%)`,
        }}
      />

      <div
        className="animate-tutor-breathe absolute -inset-2"
        style={{ animationPlayState: paused ? "paused" : "running" }}
      >
        <div
          data-avatar-motion=""
          className="h-full w-full transition-transform duration-150 ease-out"
          style={{
            transform: `scale(${1 + energy * 0.018}) translateY(${-energy * 2.5}px)`,
            transformOrigin: "50% 38%",
          }}
        >
          <img
            src={imageUrl}
            alt={`${persona.name}, avatar`}
            draggable={false}
            decoding="async"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
            style={{ objectPosition: compact ? "50% 40%" : "50% 18%" }}
          />
        </div>
      </div>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/20" />

      {observing && !compact && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="animate-scan-sweep h-20 w-full bg-gradient-to-b from-transparent via-sky-400/10 to-transparent" />
        </div>
      )}

      {paused && (
        <div className="pointer-events-none absolute inset-0 bg-slate-950/55" />
      )}

      <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/5" />
    </div>
  );
}
