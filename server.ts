import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { GoogleGenAI, Modality, type Session } from "@google/genai";
import {
  applyLessonContextUpdate,
  buildTutorSystemInstruction,
  parseLessonConfig,
  sanitizeText,
  type LessonSessionConfig,
} from "./server/lesson-config.ts";
import { mapLiveServerMessage } from "./server/protocol.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
// `npm start` passes --production instead of a shell-only NODE_ENV prefix,
// so the script works the same on Windows, macOS and Linux.
const IS_PRODUCTION =
  process.env.NODE_ENV === "production" ||
  process.argv.includes("--production");
if (IS_PRODUCTION) {
  process.env.NODE_ENV = "production";
}
const HOST =
  process.env.HOST?.trim() || (IS_PRODUCTION ? "0.0.0.0" : "127.0.0.1");

// Gemini Developer API. The SDK appends the API version to this root,
// so do not include /v1beta here.
const GEMINI_API_BASE_URL = `${
  (process.env.GEMINI_API_BASE_URL?.trim() ||
    "https://generativelanguage.googleapis.com/").replace(/\/+$/, "")
}/`;
const LIVE_API_VERSION = "v1beta";
const LIVE_MODEL = "gemini-4-live";
const MAX_RECONNECT_ATTEMPTS = 5;
const LIVE_WS_PATH = "/ws/live";
// Snapshots are the largest client message (1280px JPEG in base64).
const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024;
const MAX_LIVE_CONNECTIONS = 10;
const WS_HEARTBEAT_INTERVAL_MS = 30_000;

// Dedicated module-scope client for Live API (requires v1beta)
const defaultLiveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: LIVE_API_VERSION,
  httpOptions: {
    baseUrl: GEMINI_API_BASE_URL,
    headers: {
      "User-Agent": "aula-viva",
    },
  },
});

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

type HeartbeatSocket = WebSocket & { isAlive: boolean };

function rejectUpgrade(
  socket: Duplex,
  statusCode: number,
  message: string
): void {
  const statusText = http.STATUS_CODES[statusCode] ?? "Error";
  socket.once("finish", () => socket.destroy());
  socket.end(
    `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
      "Connection: close\r\n" +
      "Content-Type: text/plain; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(message)}\r\n\r\n` +
      message
  );
}

function isAllowedOrigin(
  origin: string | undefined,
  requestHost: string | undefined,
  allowedHosts: Set<string>
): boolean {
  // Browsers always send Origin; non-browser clients omit it.
  if (!origin) return true;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  if (!originHost) return false;

  return (
    originHost === requestHost?.toLowerCase() || allowedHosts.has(originHost)
  );
}

function readAllowedOriginHosts(): Set<string> {
  const hosts = new Set<string>();
  const appUrl = process.env.APP_URL?.trim();
  if (!appUrl) return hosts;

  try {
    hosts.add(new URL(appUrl).host.toLowerCase());
  } catch {
    // Ignore a malformed APP_URL; same-origin requests still work.
  }
  return hosts;
}

export interface CreateTutorServerOptions {
  liveClient?: GoogleGenAI;
  apiKey?: string;
  serveClient?: boolean;
  maxConnections?: number;
}

export async function createTutorServer(
  options: CreateTutorServerOptions = {}
): Promise<{
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
}> {
  const app = express();
  const liveAi = options.liveClient ?? defaultLiveAi;
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
  const maxConnections = options.maxConnections ?? MAX_LIVE_CONNECTIONS;
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(apiKey),
      model: LIVE_MODEL,
      baseUrl: GEMINI_API_BASE_URL,
      apiVersion: LIVE_API_VERSION,
    });
  });

  app.get("/api/voices", async (_req, res) => {
    if (!apiKey) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured." });
      return;
    }
    try {
      const result = await liveAi.voices.list({
        type: ["prebuilt"],
        page_size: 40,
      });
      res.json({ voices: result.voices ?? [] });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch voices";
      res.status(500).json({ error: message });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });
  const allowedOriginHosts = readAllowedOriginHosts();

  server.on("upgrade", (req, socket, head) => {
    let pathname: string;
    try {
      pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    } catch {
      return;
    }
    // Own only the live channel; Vite's HMR uses its own port. Rejecting
    // other paths avoids leaving upgrade sockets without an owner.
    if (pathname !== LIVE_WS_PATH) {
      rejectUpgrade(socket, 404, "Not found");
      return;
    }

    if (
      !isAllowedOrigin(req.headers.origin, req.headers.host, allowedOriginHosts)
    ) {
      rejectUpgrade(socket, 403, "Forbidden origin");
      return;
    }
    if (wss.clients.size >= maxConnections) {
      rejectUpgrade(socket, 503, "Too many connections");
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  // Drop clients that stop answering pings (closed tabs, dead proxies).
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const socket = client as HeartbeatSocket;
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, WS_HEARTBEAT_INTERVAL_MS);
  wss.on("close", () => clearInterval(heartbeat));

  wss.on("connection", (clientWs) => {
    const heartbeatSocket = clientWs as HeartbeatSocket;
    heartbeatSocket.isAlive = true;
    clientWs.on("pong", () => {
      heartbeatSocket.isAlive = true;
    });
    clientWs.on("error", () => {
      // ws closes the socket after protocol/payload errors; teardown runs on close.
    });

    let session: Session | null = null;
    let isClosing = false;
    let currentConfig: LessonSessionConfig | null = null;
    let resumptionHandle: string | undefined;
    let reconnectAttempts = 0;
    let reconnectTimer: NodeJS.Timeout | null = null;
    let sessionGeneration = 0;

    const closeGeminiSession = () => {
      // Invalidate the callbacks of the session being closed so they cannot
      // report a close or leak events into its replacement.
      sessionGeneration += 1;
      const activeSession = session;
      session = null;
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close errors during teardown
        }
      }
    };

    const clearReconnectTimer = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    async function connectGeminiSession(
      cfg: LessonSessionConfig,
      greet: boolean
    ): Promise<void> {
      closeGeminiSession();
      const generation = sessionGeneration;

      const connectedSession = await liveAi.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: cfg.voiceName,
              },
            },
          },
          systemInstruction: buildTutorSystemInstruction(cfg),
          // Keeps long classes alive past the model's audio-video session
          // limit and lets a dropped connection resume the same class.
          contextWindowCompression: { slidingWindow: {} },
          sessionResumption: resumptionHandle
            ? { handle: resumptionHandle }
            : {},
        },
        callbacks: {
          onmessage: (message) => {
            if (
              generation !== sessionGeneration ||
              isClosing ||
              clientWs.readyState !== WebSocket.OPEN
            ) {
              return;
            }
            // Real traffic proves the connection is healthy; a connection
            // that closes right after opening must not reset the backoff.
            reconnectAttempts = 0;
            const update = message.sessionResumptionUpdate;
            if (update?.resumable && update.newHandle) {
              resumptionHandle = update.newHandle;
            }
            for (const event of mapLiveServerMessage(message)) {
              safeSend(clientWs, event);
            }
          },
          onerror: (errEvent) => {
            if (generation !== sessionGeneration || isClosing) return;
            const errMsg =
              errEvent?.message || "Error en la sesión en vivo con Gemini.";
            safeSend(clientWs, { type: "error", message: errMsg });
          },
          onclose: (closeEvent) => {
            if (generation !== sessionGeneration || isClosing) return;
            session = null;
            scheduleReconnect(closeEvent?.reason || "Sesión finalizada.");
          },
        },
      });

      if (
        generation !== sessionGeneration ||
        isClosing ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        try {
          connectedSession.close();
        } catch {
          // Ignore close errors if the client left during setup
        }
        return;
      }

      session = connectedSession;
      safeSend(clientWs, { type: "ready", config: cfg });

      if (!greet) return;

      // Trigger a warm concise welcome from the tutor
      const greetPrompt =
        cfg.language === "English"
          ? `[Class started] Greet the student warmly in English, introduce yourself briefly as ${cfg.personaName}, confirm the topic "${cfg.topic}" (${cfg.level} level), and invite them to speak, ask a question, or share their camera/screen.`
          : `[Inicio de la clase] Saluda brevemente al estudiante en ${cfg.language}, preséntate como ${cfg.personaName}, confirma el tema "${cfg.topic}" (nivel ${cfg.level}) e invítalo a hablar o mostrar su cámara o pantalla para empezar.`;

      connectedSession.sendClientContent({
        turns: [{ role: "user", parts: [{ text: greetPrompt }] }],
        turnComplete: true,
      });
    }

    async function reconnectSession(): Promise<void> {
      if (
        isClosing ||
        !currentConfig ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      try {
        await connectGeminiSession(currentConfig, false);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "No se pudo reconectar con Gemini Live.";
        scheduleReconnect(message);
      }
    }

    function scheduleReconnect(reason: string): void {
      if (
        reconnectTimer ||
        isClosing ||
        !currentConfig ||
        clientWs.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        safeSend(clientWs, { type: "session_closed", reason });
        return;
      }
      const attempt = reconnectAttempts++;
      const delay = attempt === 0 ? 0 : Math.min(5000, 500 * 2 ** (attempt - 1));
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void reconnectSession();
      }, delay);
    }

    clientWs.on("message", async (rawData) => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        safeSend(clientWs, { type: "error", message: "Invalid JSON payload." });
        return;
      }

      const msgType = parsed.type;

      if (msgType === "start") {
        if (!apiKey) {
          safeSend(clientWs, {
            type: "error",
            message:
              "No se encontró GEMINI_API_KEY en el servidor. Configura tu clave en el archivo .env.",
          });
          return;
        }

        clearReconnectTimer();
        resumptionHandle = undefined;
        reconnectAttempts = 0;

        const rawCfg = (parsed.config ?? {}) as Record<string, unknown>;
        currentConfig = parseLessonConfig(rawCfg);

        try {
          await connectGeminiSession(currentConfig, true);
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : `No se pudo conectar con ${LIVE_MODEL}.`;
          safeSend(clientWs, { type: "error", message });
        }
        return;
      }

      if (msgType === "stop") {
        clearReconnectTimer();
        currentConfig = null;
        closeGeminiSession();
        safeSend(clientWs, { type: "stopped" });
        return;
      }

      if (!session) {
        return;
      }

      if (msgType === "audio" && typeof parsed.data === "string") {
        try {
          session.sendRealtimeInput({
            audio: {
              data: parsed.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // Ignore transient send errors if session just closed
        }
        return;
      }

      if (msgType === "video" && typeof parsed.data === "string") {
        try {
          session.sendRealtimeInput({
            video: {
              data: parsed.data,
              mimeType: "image/jpeg",
            },
          });
        } catch {
          // Ignore transient frame errors
        }
        return;
      }

      if (msgType === "snapshot" && typeof parsed.data === "string") {
        const promptText = sanitizeText(
          parsed.prompt,
          "Acabo de enviarte una captura de alta resolución. Obsérvala con detalle y dime qué ves o ayúdame con ella.",
          500
        );
        try {
          session.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    inlineData: {
                      data: parsed.data,
                      mimeType: "image/jpeg",
                    },
                  },
                  { text: promptText },
                ],
              },
            ],
            turnComplete: true,
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "No se pudo enviar la captura.";
          safeSend(clientWs, { type: "error", message });
        }
        return;
      }

      if (msgType === "text" && typeof parsed.text === "string") {
        const text = parsed.text.trim().slice(0, 4000);
        if (!text) return;
        try {
          session.sendClientContent({
            turns: [{ role: "user", parts: [{ text }] }],
            turnComplete: true,
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "No se pudo enviar el mensaje.";
          safeSend(clientWs, { type: "error", message });
        }
        return;
      }

      if (msgType === "update_context" && currentConfig) {
        const rawCfg = (parsed.config ?? {}) as Record<string, unknown>;
        currentConfig = applyLessonContextUpdate(currentConfig, rawCfg);

        try {
          session.sendContextUpdate({
            systemInstruction: buildTutorSystemInstruction(currentConfig),
          });
          safeSend(clientWs, { type: "context_updated", config: currentConfig });
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "No se pudo actualizar el contexto.";
          safeSend(clientWs, { type: "error", message });
        }
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      clearReconnectTimer();
      closeGeminiSession();
    });
  });

  if (options.serveClient !== false) {
    if (!IS_PRODUCTION) {
      // Dev-only: Vite is a devDependency and must not load in production.
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, "dist");
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get("*", (_req, res) => {
          res.sendFile(path.join(distDir, "index.html"));
        });
      }
    }
  }

  return { app, server, wss };
}

export async function startServer(): Promise<void> {
  const { server } = await createTutorServer();
  const displayHost =
    HOST === "0.0.0.0" || HOST === "::" || HOST === "127.0.0.1" || HOST === "::1"
      ? "localhost"
      : HOST;
  const displayUrl =
    (IS_PRODUCTION && process.env.APP_URL?.trim()) ||
    `http://${displayHost}:${PORT}`;

  server.listen(PORT, HOST, () => {
    console.log(`Aula Viva server running on ${displayUrl}`);
    console.log(`Listening on ${HOST}:${PORT}`);
    console.log(
      `Gemini endpoint: ${GEMINI_API_BASE_URL} (${LIVE_API_VERSION})`
    );
  });
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
