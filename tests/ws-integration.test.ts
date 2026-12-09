import type { AddressInfo } from "node:net";
import type http from "node:http";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { WebSocket, type WebSocketServer } from "ws";
import { InteractionStatus, type GoogleGenAI } from "@google/genai";
import { createTutorServer } from "../server";

type Message = Record<string, any>;

// tsconfig targets ES2022; Promise.withResolvers is ES2024.
function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeLive {
  liveClient: GoogleGenAI;
  session: {
    sendClientContent: Mock;
    sendRealtimeInput: Mock;
    sendContextUpdate: Mock;
    close: Mock;
  };
  connect: Mock;
  getCallbacks: () => Message | null;
  getConnectParams: () => Message | null;
}

function createFakeLive(): FakeLive {
  let callbacks: Message | null = null;
  let connectParams: Message | null = null;

  const session = {
    sendClientContent: vi.fn(),
    sendRealtimeInput: vi.fn(),
    sendContextUpdate: vi.fn(),
    close: vi.fn(),
  };

  const connect = vi.fn(async (params: Message) => {
    callbacks = params.callbacks;
    connectParams = params;
    return session;
  });

  const liveClient = {
    live: { connect },
    voices: { list: vi.fn(async () => ({ voices: [] })) },
  } as unknown as GoogleGenAI;

  return {
    liveClient,
    session,
    connect,
    getCallbacks: () => callbacks,
    getConnectParams: () => connectParams,
  };
}

interface TestServer {
  fake: FakeLive;
  server: http.Server;
  wss: WebSocketServer;
  port: number;
  close: () => Promise<void>;
}

async function startTestServer(
  apiKey = "test-key",
  maxConnections?: number
): Promise<TestServer> {
  const fake = createFakeLive();
  const { server, wss } = await createTutorServer({
    liveClient: fake.liveClient,
    apiKey,
    serveClient: false,
    maxConnections,
  });

  const listening = deferred<void>();
  server.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  const port = (server.address() as AddressInfo).port;

  return {
    fake,
    server,
    wss,
    port,
    close: async () => {
      const wssClosed = deferred<void>();
      wss.close(() => wssClosed.resolve());
      await wssClosed.promise;

      const serverClosed = deferred<void>();
      server.close(() => serverClosed.resolve());
      await serverClosed.promise;
    },
  };
}

function openSocket(port: number): Promise<WebSocket> {
  const connecting = deferred<WebSocket>();
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/live`);
  socket.once("open", () => connecting.resolve(socket));
  socket.once("error", connecting.reject);
  return connecting.promise;
}

function upgradeStatus(
  port: number,
  origin: string,
  path = "/ws/live"
): Promise<number> {
  const result = deferred<number>();
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, { origin });
  socket.once("open", () => {
    socket.close();
    result.reject(new Error("Expected the upgrade to be rejected"));
  });
  socket.once("unexpected-response", (_req, res) => {
    res.resume();
    result.resolve(res.statusCode ?? 0);
  });
  socket.once("error", result.reject);
  return result.promise;
}

function trackMessages(socket: WebSocket) {
  const messages: Message[] = [];
  const waiters: Array<() => void> = [];

  socket.on("message", (data) => {
    messages.push(JSON.parse(data.toString()) as Message);
    for (const wake of waiters.splice(0)) wake();
  });

  return {
    async next<T extends Message = Message>(
      predicate: (message: Message) => boolean,
      timeoutMs = 2000
    ): Promise<T> {
      const startedAt = Date.now();
      while (true) {
        const index = messages.findIndex(predicate);
        if (index >= 0) return messages.splice(index, 1)[0] as T;

        const remaining = timeoutMs - (Date.now() - startedAt);
        if (remaining <= 0) {
          throw new Error("Timed out waiting for a WebSocket message");
        }

        // Integration test: real socket traffic needs a deadline; fake timers
        // cannot advance a message that has not reached the process yet.
        const waiter = deferred<void>();
        const timer = setTimeout(
          () => waiter.reject(new Error("Timed out waiting for a WebSocket message")),
          remaining
        );
        waiters.push(() => {
          clearTimeout(timer);
          waiter.resolve();
        });
        await waiter.promise;
      }
    },
  };
}

describe("WebSocket integration", () => {
  let testServer: TestServer | null = null;
  let socket: WebSocket | null = null;

  afterEach(async () => {
    socket?.close();
    socket = null;
    if (testServer) {
      await testServer.close();
      testServer = null;
    }
  });

  it("starts a lesson, sanitizes config and sends the welcome prompt", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(
      JSON.stringify({
        type: "start",
        config: {
          topic: "  Álgebra lineal  ",
          level: "Avanzado",
          language: "English",
          voiceName: "Puck",
          personaName: "Prof. Mateo",
          personaRole: "Programación",
          personaStyle: "Directo y práctico",
        },
      })
    );

    const ready = await messages.next((message) => message.type === "ready");
    expect(ready.config).toMatchObject({
      topic: "Álgebra lineal",
      level: "Avanzado",
      language: "English",
      voiceName: "Puck",
      personaName: "Prof. Mateo",
    });

    expect(testServer.fake.connect).toHaveBeenCalledTimes(1);
    const connectParams = testServer.fake.getConnectParams();
    expect(connectParams?.model).toBe("gemini-4-live");
    expect(connectParams?.config.systemInstruction).toContain("Álgebra lineal");
    expect(connectParams?.config.contextWindowCompression).toEqual({
      slidingWindow: {},
    });
    expect(connectParams?.config.sessionResumption).toEqual({});
    expect(
      connectParams?.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName
    ).toBe("Puck");

    expect(testServer.fake.session.sendClientContent).toHaveBeenCalledWith(
      expect.objectContaining({
        turnComplete: true,
        turns: [
          expect.objectContaining({
            role: "user",
            parts: [expect.objectContaining({ text: expect.stringContaining("Álgebra lineal") })],
          }),
        ],
      })
    );
  });

  it("relays Gemini callbacks as client events in order", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(JSON.stringify({ type: "start", config: {} }));
    await messages.next((message) => message.type === "ready");

    const callbacks = testServer.fake.getCallbacks();
    expect(callbacks).not.toBeNull();

    callbacks!.onmessage({
      serverContent: {
        inputTranscription: { text: "Hola" },
        outputTranscription: { text: "Buenas" },
        modelTurn: {
          parts: [
            { inlineData: { data: "AAA" } },
            { text: "respuesta visible" },
            { text: "interno", thought: true },
          ],
        },
        interrupted: true,
        turnComplete: true,
        interactionStatus: InteractionStatus.IN_PROGRESS,
      },
    });

    expect(await messages.next((message) => message.type === "input_transcript")).toEqual({
      type: "input_transcript",
      text: "Hola",
    });
    expect(await messages.next((message) => message.type === "output_transcript")).toEqual({
      type: "output_transcript",
      text: "Buenas",
    });
    expect(await messages.next((message) => message.type === "audio")).toEqual({
      type: "audio",
      data: "AAA",
      mimeType: "audio/pcm;rate=24000",
    });
    expect(await messages.next((message) => message.type === "model_text")).toEqual({
      type: "model_text",
      text: "respuesta visible",
    });
    expect(await messages.next((message) => message.type === "interrupted")).toEqual({
      type: "interrupted",
    });
    expect(await messages.next((message) => message.type === "turn_complete")).toEqual({
      type: "turn_complete",
    });
    expect(
      await messages.next((message) => message.type === "interaction_status")
    ).toEqual({
      type: "interaction_status",
      status: InteractionStatus.IN_PROGRESS,
    });
  });

  it("forwards audio, video, snapshots and text to Gemini", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(JSON.stringify({ type: "start", config: {} }));
    await messages.next((message) => message.type === "ready");

    socket.send(JSON.stringify({ type: "audio", data: "PCM" }));
    socket.send(JSON.stringify({ type: "video", data: "JPEG" }));
    socket.send(
      JSON.stringify({ type: "snapshot", data: "SNAP", prompt: "  mira esto  " })
    );
    socket.send(JSON.stringify({ type: "text", text: "  explica  " }));

    await vi.waitFor(() => {
      expect(testServer!.fake.session.sendRealtimeInput).toHaveBeenCalledWith({
        audio: { data: "PCM", mimeType: "audio/pcm;rate=16000" },
      });
      expect(testServer!.fake.session.sendRealtimeInput).toHaveBeenCalledWith({
        video: { data: "JPEG", mimeType: "image/jpeg" },
      });
      expect(testServer!.fake.session.sendClientContent).toHaveBeenCalledWith(
        expect.objectContaining({
          turns: [
            expect.objectContaining({
              parts: [
                expect.objectContaining({
                  inlineData: { data: "SNAP", mimeType: "image/jpeg" },
                }),
                { text: "mira esto" },
              ],
            }),
          ],
        })
      );
      expect(testServer!.fake.session.sendClientContent).toHaveBeenCalledWith(
        expect.objectContaining({
          turns: [
            expect.objectContaining({
              parts: [{ text: "explica" }],
            }),
          ],
        })
      );
    });
  });

  it("updates the lesson context and confirms it to the client", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(
      JSON.stringify({
        type: "start",
        config: { topic: "Cálculo", level: "Avanzado", voiceName: "Kore" },
      })
    );
    await messages.next((message) => message.type === "ready");

    socket.send(
      JSON.stringify({
        type: "update_context",
        config: { topic: "Integrales", level: "Experto" },
      })
    );

    const updated = await messages.next(
      (message) => message.type === "context_updated"
    );
    expect(updated.config.topic).toBe("Integrales");
    expect(updated.config.level).toBe("Avanzado");
    expect(testServer.fake.session.sendContextUpdate).toHaveBeenCalledWith({
      systemInstruction: expect.stringContaining("Integrales"),
    });
  });

  it("stops the session and closes the Gemini session", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(JSON.stringify({ type: "start", config: {} }));
    await messages.next((message) => message.type === "ready");

    socket.send(JSON.stringify({ type: "stop" }));

    expect(await messages.next((message) => message.type === "stopped")).toEqual({
      type: "stopped",
    });
    expect(testServer.fake.session.close).toHaveBeenCalledTimes(1);
  });

  it("reports invalid JSON and missing API keys", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send("{not-json");
    expect(await messages.next((message) => message.type === "error")).toMatchObject({
      type: "error",
      message: "Invalid JSON payload.",
    });

    socket.close();
    socket = null;
    await testServer.close();
    testServer = null;

    testServer = await startTestServer("");
    socket = await openSocket(testServer.port);
    const noKeyMessages = trackMessages(socket);
    socket.send(JSON.stringify({ type: "start", config: {} }));

    expect(
      await noKeyMessages.next((message) => message.type === "error")
    ).toMatchObject({
      type: "error",
      message: expect.stringContaining("GEMINI_API_KEY"),
    });
  });

  it("rejects cross-origin upgrades and accepts same-origin ones", async () => {
    testServer = await startTestServer();
    const port = testServer.port;

    expect(await upgradeStatus(port, "https://evil.example")).toBe(403);
    expect(
      await upgradeStatus(port, `http://127.0.0.1:${port}`, "/not-live")
    ).toBe(404);

    const connected = deferred<WebSocket>();
    const sameOrigin = new WebSocket(`ws://127.0.0.1:${port}/ws/live`, {
      origin: `http://127.0.0.1:${port}`,
    });
    sameOrigin.once("open", () => connected.resolve(sameOrigin));
    sameOrigin.once("error", connected.reject);
    socket = await connected.promise;
    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it("closes connections whose message exceeds the payload limit", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);

    const closed = deferred<number>();
    socket.once("close", (code) => closed.resolve(code));
    socket.send("x".repeat(3 * 1024 * 1024));
    expect(await closed.promise).toBe(1009);
  });

  it("rejects connections above the configured limit", async () => {
    testServer = await startTestServer("test-key", 1);
    socket = await openSocket(testServer.port);
    await vi.waitFor(() => {
      expect(testServer!.wss.clients.size).toBe(1);
    });

    expect(
      await upgradeStatus(
        testServer.port,
        `http://127.0.0.1:${testServer.port}`
      )
    ).toBe(503);
  });

  it("reports Gemini errors and resumes the session after an unexpected close", async () => {
    testServer = await startTestServer();
    socket = await openSocket(testServer.port);
    const messages = trackMessages(socket);

    socket.send(JSON.stringify({ type: "start", config: { topic: "Álgebra" } }));
    const firstReady = await messages.next((message) => message.type === "ready");

    const callbacks = testServer.fake.getCallbacks();
    callbacks!.onerror({ message: "fallo de prueba" });
    expect(await messages.next((message) => message.type === "error")).toEqual({
      type: "error",
      message: "fallo de prueba",
    });

    // The server keeps the newest handle and reconnects with it on close.
    callbacks!.onmessage({
      sessionResumptionUpdate: { resumable: true, newHandle: "handle-1" },
    });
    callbacks!.onclose({ code: 1006, reason: "reset" });

    await vi.waitFor(() => {
      expect(testServer!.fake.connect).toHaveBeenCalledTimes(2);
    });
    expect(testServer.fake.getConnectParams()?.config.sessionResumption).toEqual({
      handle: "handle-1",
    });

    const resumedReady = await messages.next(
      (message) => message.type === "ready"
    );
    expect(resumedReady.config).toEqual(firstReady.config);

    // Resuming must continue the class, not greet the student again.
    expect(testServer.fake.session.sendClientContent).toHaveBeenCalledTimes(1);
  });
});
