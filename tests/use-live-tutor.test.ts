// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLiveTutor } from "../src/hooks/useLiveTutor";
import type { LessonConfig } from "../src/types/tutor";

const audioMock = vi.hoisted(() => ({
  metrics: { level: 0, bars: new Array(16).fill(0), isPlaying: false },
}));

vi.mock("../src/utils/audio", () => ({
  SILENT_BARS: new Array(16).fill(0),
  computeRms: () => 0,
  float32ToBase64Pcm16: () => "",
  LiveAudioPlayer: class {
    async ensureContext() {
      return {};
    }
    async setPaused() {}
    getMediaStream() {
      return null;
    }
    async enqueuePcm24k() {}
    interrupt() {}
    getOutputMetrics() {
      return audioMock.metrics;
    }
    async dispose() {}
  },
}));

interface MicHandle {
  stop: ReturnType<typeof vi.fn>;
  stream: {
    getTracks: () => Array<{ stop: () => void; enabled: boolean }>;
    getAudioTracks: () => Array<{ stop: () => void; enabled: boolean }>;
  };
}

class FakeWebSocket {
  static readonly OPEN = 1;
  static instances: FakeWebSocket[] = [];

  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  close = vi.fn(() => {
    this.readyState = 3;
  });
  send = vi.fn((data: string) => {
    this.sent.push(data);
  });

  constructor(_url: string) {
    FakeWebSocket.instances.push(this);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  emit(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const config: LessonConfig = {
  topic: "Cálculo",
  level: "Intermedio",
  language: "Español",
  voiceName: "Kore",
  personaId: "elena",
};

let micHandles: MicHandle[] = [];
let rafQueue: FrameRequestCallback[] = [];

function createMicStream(): MicHandle["stream"] {
  const stop = vi.fn();
  const track = { stop, enabled: true };
  const stream = {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  };
  micHandles.push({ stop, stream });
  return stream;
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  micHandles = [];
  rafQueue = [];
  audioMock.metrics = {
    level: 0,
    bars: new Array(16).fill(0),
    isPlaying: false,
  };
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    rafQueue.push(callback);
    return rafQueue.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      createScriptProcessor() {
        return {
          connect: vi.fn(),
          disconnect: vi.fn(),
          onaudioprocess: null as unknown,
        };
      }
      createGain() {
        return { gain: { value: 1 }, connect: vi.fn() };
      }
      async close() {
        this.state = "closed";
      }
      async resume() {}
    }
  );
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => createMicStream()),
      enumerateDevices: vi.fn(async () => []),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useLiveTutor media lifecycle", () => {
  it("stops microphone capture when the server ends the session", async () => {
    const { result } = renderHook(() => useLiveTutor(config));

    await act(async () => {
      await result.current.startSession();
    });

    const ws = FakeWebSocket.instances[0];
    act(() => ws.open());
    expect(JSON.parse(ws.sent[0]).type).toBe("start");

    act(() => ws.emit({ type: "ready" }));
    expect(result.current.isConnected).toBe(true);

    act(() => ws.emit({ type: "session_closed", reason: "reintentos agotados" }));

    expect(micHandles[0]?.stop).toHaveBeenCalledTimes(1);
    expect(result.current.isConnected).toBe(false);
    expect(ws.close).toHaveBeenCalled();
  });

  it("does not tear down a new session when a replaced socket closes", async () => {
    const { result } = renderHook(() => useLiveTutor(config));

    await act(async () => {
      await result.current.startSession();
    });
    const firstWs = FakeWebSocket.instances[0];
    act(() => firstWs.open());
    act(() => firstWs.emit({ type: "ready" }));
    expect(result.current.isConnected).toBe(true);

    await act(async () => {
      await result.current.startSession();
    });
    const secondMic = micHandles[1];
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(secondMic).toBeDefined();

    act(() => firstWs.onclose?.());

    expect(secondMic!.stop).not.toHaveBeenCalled();
    expect(result.current.isConnecting).toBe(true);
  });

  it("publishes audio metrics at a reduced cadence and skips idle frames", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useLiveTutor(config);
    });
    expect(result.current.outputBars).toHaveLength(16);
    expect(renders).toBe(1);

    const runFrame = (now: number) => {
      const callback = rafQueue.shift();
      expect(callback).toBeDefined();
      act(() => callback!(now));
    };

    runFrame(100);
    runFrame(120);
    runFrame(150);
    expect(renders).toBe(1);

    audioMock.metrics = {
      level: 0.6,
      bars: new Array(16).fill(0.6),
      isPlaying: true,
    };
    runFrame(200);
    expect(renders).toBe(2);

    audioMock.metrics = {
      level: 0.5,
      bars: new Array(16).fill(0.2),
      isPlaying: true,
    };
    runFrame(220);
    expect(renders).toBe(2);

    audioMock.metrics = {
      level: 0.4,
      bars: new Array(16).fill(0.3),
      isPlaying: true,
    };
    runFrame(280);
    expect(renders).toBe(3);
  });
});
