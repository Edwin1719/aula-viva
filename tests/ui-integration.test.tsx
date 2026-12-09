// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";

const tutor = vi.hoisted(() => ({
  config: {
    topic: "Cálculo diferencial e integrales",
    level: "Intermedio",
    language: "Español",
    voiceName: "Kore",
    personaId: "elena",
  },
  updateLessonConfig: vi.fn(),
  isConnected: false,
  isConnecting: false,
  isMuted: false,
  isAudioPaused: false,
  visualMode: "off" as "off" | "camera" | "screen",
  availableCameras: [] as MediaDeviceInfo[],
  errorMsg: null as string | null,
  clearError: vi.fn(),
  transcript: [] as Array<{
    id: string;
    speaker: "user" | "tutor" | "system";
    text: string;
    timestamp: number;
    isFinal: boolean;
  }>,
  clearTranscript: vi.fn(),
  liveCaption: null,
  avatarState: "idle" as const,
  outputLevel: 0,
  outputBars: new Array(16).fill(0),
  micLevel: 0,
  sessionSeconds: 0,
  mediaStreamVersion: 0,
  attachPreviewStream: vi.fn(),
  startSession: vi.fn(),
  stopSession: vi.fn(),
  toggleMute: vi.fn(),
  toggleAudioPause: vi.fn(),
  setVisualSource: vi.fn(),
  switchCamera: vi.fn(),
  captureHdSnapshot: vi.fn(),
  sendTextMessage: vi.fn(),
  lipSyncAudio: null,
}));

vi.mock("../src/hooks/useLiveTutor", () => ({
  useLiveTutor: () => tutor,
}));

vi.mock("../src/components/TutorAvatar3D", () => ({
  default: () => <div data-testid="avatar-3d" />,
}));

vi.mock("../src/components/MathMarkdown", () => ({
  MathMarkdown: ({ content }: { content: string }) => <span>{content}</span>,
}));

function resetTutor() {
  tutor.config = {
    topic: "Cálculo diferencial e integrales",
    level: "Intermedio",
    language: "Español",
    voiceName: "Kore",
    personaId: "elena",
  };
  tutor.isConnected = false;
  tutor.isConnecting = false;
  tutor.isMuted = false;
  tutor.isAudioPaused = false;
  tutor.visualMode = "off";
  tutor.availableCameras = [];
  tutor.errorMsg = null;
  tutor.transcript = [];
  tutor.liveCaption = null;
  tutor.avatarState = "idle";
  tutor.outputLevel = 0;
  tutor.outputBars = new Array(16).fill(0);
  tutor.micLevel = 0;
  tutor.sessionSeconds = 0;
  tutor.mediaStreamVersion = 0;
  tutor.lipSyncAudio = null;
}

afterEach(cleanup);

describe("UI integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTutor();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("renders the lesson shell and starts a lesson", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText("Aula Viva")).toBeTruthy();
    const startButtons = screen.getAllByRole("button", { name: "Iniciar clase" });
    expect(startButtons).toHaveLength(2);

    await user.click(startButtons[0]);
    expect(tutor.startSession).toHaveBeenCalledTimes(1);
  });

  it("ends a connected lesson", async () => {
    const user = userEvent.setup();
    tutor.isConnected = true;
    render(<App />);

    const stopButtons = screen.getAllByRole("button", { name: "Finalizar clase" });
    expect(stopButtons.length).toBeGreaterThan(0);

    await user.click(stopButtons[0]);
    expect(tutor.stopSession).toHaveBeenCalledTimes(1);
  });

  it("switches to the transcript when connected and sends a text message", async () => {
    const user = userEvent.setup();
    tutor.isConnected = true;
    tutor.transcript = [
      {
        id: "1",
        speaker: "tutor",
        text: "Hola, soy tu tutora.",
        timestamp: 0,
        isFinal: true,
      },
    ];
    render(<App />);

    const composer = await screen.findByPlaceholderText(
      "Escribe una pregunta, fórmula o código..."
    );
    expect(composer).toBeTruthy();
    expect(screen.getAllByText("Hola, soy tu tutora.").length).toBeGreaterThan(0);

    await user.type(composer, "¿Qué es una derivada?");
    await user.click(screen.getByTitle("Enviar mensaje"));

    expect(tutor.sendTextMessage).toHaveBeenCalledWith("¿Qué es una derivada?");
  });

  it("wires camera, screen, microphone, pause and snapshot controls", async () => {
    const user = userEvent.setup();
    tutor.isConnected = true;
    tutor.visualMode = "camera";
    render(<App />);

    const nav = screen.getByRole("navigation");
    await user.click(within(nav).getByRole("button", { name: "Pantalla" }));
    expect(tutor.setVisualSource).toHaveBeenCalledWith("screen");

    await user.click(screen.getByRole("button", { name: "Micrófono" }));
    expect(tutor.toggleMute).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Pausar audio" }));
    expect(tutor.toggleAudioPause).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Instantánea HD" }));
    expect(tutor.captureHdSnapshot).toHaveBeenCalledTimes(1);
  });

  it("shows and clears an error banner", async () => {
    const user = userEvent.setup();
    tutor.errorMsg = "Fallo de prueba";
    render(<App />);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Fallo de prueba");

    await user.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(tutor.clearError).toHaveBeenCalledTimes(1);
  });

  it("updates the topic and level from the lesson sidebar", async () => {
    const user = userEvent.setup();
    render(<App />);

    const sidebar = screen.getByRole("complementary");
    const topicInput = within(sidebar).getByLabelText("Tema de la lección");

    await user.clear(topicInput);
    await user.type(topicInput, "Integrales{Enter}");
    expect(tutor.updateLessonConfig).toHaveBeenCalledWith({ topic: "Integrales" });

    await user.click(within(sidebar).getByRole("button", { name: "Avanzado" }));
    expect(tutor.updateLessonConfig).toHaveBeenCalledWith({ level: "Avanzado" });
  });

  it("switches between lesson and transcript tabs", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByLabelText("Tema de la lección")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Transcripción" }));
    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(
          "Inicia la clase para chatear por texto o voz..."
        )
      ).toBeTruthy();
    });

    await user.click(screen.getByRole("button", { name: "Lección" }));
    expect(screen.getByLabelText("Tema de la lección")).toBeTruthy();
  });
});
