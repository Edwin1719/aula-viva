import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  MessageSquareText,
  Send,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  LESSON_LANGUAGES,
  QUICK_TOPICS,
  TUTOR_PERSONAS,
  VOICE_OPTIONS,
} from "../data/personas";
import type {
  LessonConfig,
  LessonLevel,
  TranscriptMessage,
  TutorPersona,
  TutorVoiceName,
  VisualSourceMode,
} from "../types/tutor";
import { MathMarkdown } from "./MathMarkdown";
import { getPersonaInitials } from "../utils/persona";

export type SidebarTab = "transcript" | "lesson";

interface LessonSidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  config: LessonConfig;
  onUpdateConfig: (partial: Partial<LessonConfig>) => void;
  activePersona: TutorPersona;
  transcript: TranscriptMessage[];
  onClearTranscript: () => void;
  onSendText: (text: string) => void;
  onCaptureSnapshot: (prompt?: string) => void;
  isConnected: boolean;
  visualMode: VisualSourceMode;
}

const LEVELS: LessonLevel[] = ["Básico", "Intermedio", "Avanzado"];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const LessonSidebar = React.memo(function LessonSidebar({
  activeTab,
  onTabChange,
  config,
  onUpdateConfig,
  activePersona,
  transcript,
  onClearTranscript,
  onSendText,
  onCaptureSnapshot,
  isConnected,
  visualMode,
}: LessonSidebarProps) {
  const [draftText, setDraftText] = useState("");
  const [topicInput, setTopicInput] = useState(config.topic);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTopicInput(config.topic);
  }, [config.topic]);

  useEffect(() => {
    if (activeTab === "transcript") {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [transcript, activeTab]);

  const handleSubmitMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onSendText(trimmed);
    setDraftText("");
  };

  const handleTopicCommit = () => {
    const cleaned = topicInput.trim();
    if (cleaned && cleaned !== config.topic) {
      onUpdateConfig({ topic: cleaned });
    }
  };

  const handleSelectPersona = (persona: TutorPersona) => {
    onUpdateConfig({
      personaId: persona.id,
      voiceName: persona.defaultVoice,
      topic:
        config.topic === "Cálculo diferencial e integrales" ||
        !config.topic.trim()
          ? persona.suggestedTopics[0]
          : config.topic,
    });
  };

  return (
    <aside className="flex h-full min-h-[420px] w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/95 lg:w-[400px] xl:w-[430px] shrink-0">
      {/* Segmented Tab Switcher */}
      <div className="border-b border-slate-800 p-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => onTabChange("transcript")}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              activeTab === "transcript"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>Transcripción ({transcript.length})</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange("lesson")}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              activeTab === "lesson"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Lección y Tutor</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === "lesson" ? (
        <div className="tutor-scroll flex-1 space-y-6 overflow-y-auto p-5">
          {/* Topic */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="lesson-topic-input"
                className="text-xs font-semibold text-slate-200"
              >
                Tema de la lección
              </label>
              {isConnected && (
                <span className="text-[11px] text-sky-400">
                  Actualización en vivo
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                id="lesson-topic-input"
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onBlur={handleTopicCommit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleTopicCommit();
                  }
                }}
                placeholder="Ej. Ecuaciones diferenciales, React hooks..."
                className="w-full rounded-lg border border-slate-700/90 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              {topicInput.trim() !== config.topic && (
                <button
                  type="button"
                  onClick={handleTopicCommit}
                  className="inline-flex shrink-0 items-center justify-center rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-500"
                >
                  <Check className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_TOPICS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setTopicInput(preset);
                    onUpdateConfig({ topic: preset });
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                    config.topic === preset
                      ? "border-sky-500/70 bg-sky-500/15 text-sky-200"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </section>

          {/* Level & Language */}
          <section className="grid grid-cols-1 gap-4 border-t border-slate-800/90 pt-5">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-200">
                Nivel pedagógico
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 p-1">
                {LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onUpdateConfig({ level: lvl })}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                      config.level === lvl
                        ? "bg-sky-600 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="lesson-language-select"
                className="block text-xs font-semibold text-slate-200"
              >
                Idioma de la clase
              </label>
              <select
                id="lesson-language-select"
                value={config.language}
                onChange={(e) => onUpdateConfig({ language: e.target.value })}
                className="w-full rounded-lg border border-slate-700/90 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                {LESSON_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Tutor Persona Selection */}
          <section className="space-y-3 border-t border-slate-800/90 pt-5">
            <span className="block text-xs font-semibold text-slate-200">
              Profesor virtual
            </span>
            <div className="space-y-2">
              {TUTOR_PERSONAS.map((persona) => {
                const isSelected = persona.id === config.personaId;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => handleSelectPersona(persona)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isSelected
                        ? "border-sky-500/70 bg-sky-500/10"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-sm font-semibold"
                      style={{
                        backgroundColor: `${persona.accentColor}1f`,
                        borderColor: `${persona.accentColor}66`,
                        color: persona.accentColor,
                      }}
                    >
                      {getPersonaInitials(persona.name)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-white">
                          {persona.name}
                        </span>
                        <span className="shrink-0 text-[11px] font-mono text-slate-400">
                          {persona.defaultVoice}
                        </span>
                      </div>
                      <p className="truncate text-xs text-sky-300">
                        {persona.role}
                      </p>
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">
                        {persona.styleDescription}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Voice Selection */}
          <section className="space-y-2.5 border-t border-slate-800/90 pt-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                <span>Voz del profesor</span>
              </span>
              {isConnected && (
                <span className="text-[11px] text-slate-400">
                  Reconecta al cambiar
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {VOICE_OPTIONS.map((v) => {
                const selected = config.voiceName === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({ voiceName: v.id as TutorVoiceName })
                    }
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      selected
                        ? "border-sky-500/70 bg-sky-500/15 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs font-semibold">{v.label}</div>
                    <div className="text-[11px] text-slate-400">{v.tone}</div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Transcript Header Actions */}
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2 text-xs text-slate-400">
            <span className="truncate">
              {config.topic} · {config.level}
            </span>
            {transcript.length > 0 && (
              <button
                type="button"
                onClick={onClearTranscript}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="tutor-scroll flex-1 space-y-4 overflow-y-auto p-4">
            {transcript.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <MessageSquareText className="mb-3 h-8 w-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  La transcripción aparecerá aquí en vivo
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Inicia la clase para conversar por voz, compartir tu cámara o
                  pantalla, o escribir preguntas con fórmulas y código.
                </p>
              </div>
            ) : (
              transcript.map((item) => {
                const isUser = item.speaker === "user";
                return (
                  <div
                    key={item.id}
                    className={`space-y-1.5 border-b border-slate-800/60 pb-3.5 last:border-b-0 ${
                      isUser ? "text-slate-100" : "text-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          isUser ? "text-emerald-400" : "text-sky-400"
                        }`}
                      >
                        {isUser ? "Tú" : activePersona.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatTime(item.timestamp)}
                      </span>
                    </div>

                    {item.snapshotDataUrl && (
                      <div className="overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950">
                        <img
                          src={item.snapshotDataUrl}
                          alt="Instantánea enviada al profesor"
                          className="max-h-40 w-full object-contain"
                        />
                      </div>
                    )}

                    <MathMarkdown content={item.text} />
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmitMessage}
            className="border-t border-slate-800 bg-slate-950/70 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitMessage(e);
                  }
                }}
                placeholder={
                  isConnected
                    ? "Escribe una pregunta, fórmula o código..."
                    : "Inicia la clase para chatear por texto o voz..."
                }
                className="tutor-scroll min-h-[44px] max-h-28 flex-1 resize-none rounded-lg border border-slate-700/90 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              <div className="flex flex-col gap-1.5">
                {visualMode !== "off" && isConnected && (
                  <button
                    type="button"
                    onClick={() => onCaptureSnapshot(draftText.trim() || undefined)}
                    title="Capturar instantánea de alta resolución"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-sky-400 transition-colors hover:bg-slate-800 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!isConnected || !draftText.trim()}
                  title="Enviar mensaje"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </aside>
  );
});
