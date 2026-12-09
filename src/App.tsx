import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { ControlBar } from "./components/ControlBar";
import { LessonSidebar, type SidebarTab } from "./components/LessonSidebar";
import { TutorStage } from "./components/TutorStage";
import { TUTOR_PERSONAS } from "./data/personas";
import { useLiveTutor } from "./hooks/useLiveTutor";
import type { LessonConfig } from "./types/tutor";

export default function App() {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("lesson");

  const {
    config,
    updateLessonConfig,
    isConnected,
    isConnecting,
    isMuted,
    isAudioPaused,
    visualMode,
    availableCameras,
    errorMsg,
    clearError,
    transcript,
    clearTranscript,
    liveCaption,
    avatarState,
    outputLevel,
    outputBars,
    micLevel,
    sessionSeconds,
    mediaStreamVersion,
    attachPreviewStream,
    startSession,
    stopSession,
    toggleMute,
    toggleAudioPause,
    setVisualSource,
    switchCamera,
    captureHdSnapshot,
    sendTextMessage,
    lipSyncAudio,
  } = useLiveTutor({
    topic: "Cálculo diferencial e integrales",
    level: "Intermedio",
    language: "Español",
    voiceName: "Kore",
    personaId: "elena",
  });

  const activePersona = useMemo(
    () =>
      TUTOR_PERSONAS.find((p) => p.id === config.personaId) ?? TUTOR_PERSONAS[0],
    [config.personaId]
  );

  const handleUpdateConfig = useCallback(
    (partial: Partial<LessonConfig>) => {
      void updateLessonConfig(partial);
    },
    [updateLessonConfig]
  );

  // Switch automatically to live transcript once the class connects
  useEffect(() => {
    if (isConnected) {
      setSidebarTab("transcript");
    }
  }, [isConnected]);

  const handleStartStop = () => {
    if (isConnected) {
      void stopSession();
    } else {
      void startSession();
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1120] text-slate-100 lg:h-screen lg:overflow-hidden">
      {/* Clean 3-Zone Top Bar */}
      <header className="flex items-center justify-between gap-8 border-b border-slate-800/90 bg-slate-950/80 px-6 py-3.5 backdrop-blur-sm">
        <a
          href="/"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Aula Viva
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setSidebarTab("lesson")}
            className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
              sidebarTab === "lesson" ? "text-white" : ""
            }`}
          >
            Lección
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab("transcript")}
            className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
              sidebarTab === "transcript" ? "text-white" : ""
            }`}
          >
            Transcripción
          </button>
          <button
            type="button"
            onClick={() =>
              void setVisualSource(visualMode === "camera" ? "off" : "camera")
            }
            className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
              visualMode === "camera" ? "text-sky-400" : ""
            }`}
          >
            Cámara
          </button>
          <button
            type="button"
            onClick={() =>
              void setVisualSource(visualMode === "screen" ? "off" : "screen")
            }
            className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
              visualMode === "screen" ? "text-sky-400" : ""
            }`}
          >
            Pantalla
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleStartStop}
            disabled={isConnecting}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 ${
              isConnected
                ? "bg-red-600 hover:bg-red-500"
                : "bg-sky-600 hover:bg-sky-500"
            }`}
          >
            {isConnecting
              ? "Conectando..."
              : isConnected
                ? "Finalizar clase"
                : "Iniciar clase"}
          </button>
        </div>
      </header>

      {/* Error Alert Banner (only shown on real error) */}
      {errorMsg && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-950/60 px-4 py-2.5 text-xs text-red-200 sm:mx-6"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            aria-label="Cerrar aviso"
            className="rounded p-1 text-red-300 transition-colors hover:bg-red-900/60 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Educational Call Workspace */}
      <main className="flex flex-1 flex-col gap-4 p-4 sm:p-5 lg:min-h-0">
        <div className="flex flex-1 flex-col gap-4 lg:min-h-0 lg:flex-row">
          <div className="flex-1 lg:min-h-0">
            <TutorStage
              persona={activePersona}
              config={config}
              avatarState={avatarState}
              outputLevel={outputLevel}
              outputBars={outputBars}
              micLevel={micLevel}
              isConnected={isConnected}
              visualMode={visualMode}
              mediaStreamVersion={mediaStreamVersion}
              liveCaption={liveCaption}
              transcript={transcript}
              lipSyncAudio={lipSyncAudio}
              attachPreviewStream={attachPreviewStream}
              onSelectVisualMode={(mode) => void setVisualSource(mode)}
              onCaptureSnapshot={() => captureHdSnapshot()}
            />
          </div>

          <LessonSidebar
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            config={config}
            onUpdateConfig={handleUpdateConfig}
            activePersona={activePersona}
            transcript={transcript}
            onClearTranscript={clearTranscript}
            onSendText={sendTextMessage}
            onCaptureSnapshot={captureHdSnapshot}
            isConnected={isConnected}
            visualMode={visualMode}
          />
        </div>

        {/* Bottom Control Dock */}
        <ControlBar
          isConnected={isConnected}
          isConnecting={isConnecting}
          isMuted={isMuted}
          isAudioPaused={isAudioPaused}
          visualMode={visualMode}
          canSwitchCamera={availableCameras.length > 1}
          micLevel={micLevel}
          sessionSeconds={sessionSeconds}
          onStartStop={handleStartStop}
          onToggleMute={toggleMute}
          onToggleAudioPause={() => void toggleAudioPause()}
          onSelectVisualMode={(mode) => void setVisualSource(mode)}
          onSwitchCamera={() => void switchCamera()}
          onCaptureSnapshot={() => captureHdSnapshot()}
        />
      </main>
    </div>
  );
}
