import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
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
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const HOST =
  process.env.HOST?.trim() || (IS_PRODUCTION ? "0.0.0.0" : "127.0.0.1");

// Gemini Developer API. The SDK appends the API version to this root,
// so do not include /v1beta here.
const GEMINI_API_BASE_URL = `${
  (process.env.GEMINI_API_BASE_URL?.trim() ||
    "https://generativelanguage.googleapis.com/").replace(/\/+$/, "")
}/`;
const LIVE_API_VERSION = "v1beta";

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

export interface CreateTutorServerOptions {
  liveClient?: GoogleGenAI;
  apiKey?: string;
  serveClient?: boolean;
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
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(apiKey),
      model: "gemini-4-live",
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
  const wss = new WebSocketServer({ server, path: "/ws/live" });

  wss.on("connection", (clientWs) => {
    let session: Session | null = null;
    let isClosing = false;
    let currentConfig: LessonSessionConfig | null = null;

    const closeGeminiSession = () => {
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors during teardown
        }
        session = null;
      }
    };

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

        closeGeminiSession();

        const rawCfg = (parsed.config ?? {}) as Record<string, unknown>;
        currentConfig = parseLessonConfig(rawCfg);

        const systemInstruction = buildTutorSystemInstruction(currentConfig);

        try {
          const connectedSession = await liveAi.live.connect({
            model: "gemini-4-live",
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: currentConfig.voiceName,
                  },
                },
              },
              systemInstruction,
            },
            callbacks: {
              onmessage: (message) => {
                if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;
                for (const event of mapLiveServerMessage(message)) {
                  safeSend(clientWs, event);
                }
              },
              onerror: (errEvent) => {
                if (isClosing) return;
                const errMsg =
                  errEvent?.message || "Error en la sesión en vivo con Gemini.";
                safeSend(clientWs, { type: "error", message: errMsg });
              },
              onclose: (closeEvent) => {
                if (isClosing) return;
                session = null;
                safeSend(clientWs, {
                  type: "session_closed",
                  code: closeEvent?.code,
                  reason: closeEvent?.reason || "Sesión finalizada.",
                });
              },
            },
          });

          if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
            connectedSession.close();
            return;
          }

          session = connectedSession;
          safeSend(clientWs, { type: "ready", config: currentConfig });

          // Trigger a warm concise welcome from the tutor
          const greetPrompt =
            currentConfig.language === "English"
              ? `[Class started] Greet the student warmly in English, introduce yourself briefly as ${currentConfig.personaName}, confirm the topic "${currentConfig.topic}" (${currentConfig.level} level), and invite them to speak, ask a question, or share their camera/screen.`
              : `[Inicio de la clase] Saluda brevemente al estudiante en ${currentConfig.language}, preséntate como ${currentConfig.personaName}, confirma el tema "${currentConfig.topic}" (nivel ${currentConfig.level}) e invítalo a hablar o mostrar su cámara o pantalla para empezar.`;

          session.sendClientContent({
            turns: [{ role: "user", parts: [{ text: greetPrompt }] }],
            turnComplete: true,
          });
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "No se pudo conectar con gemini-4-live.";
          safeSend(clientWs, { type: "error", message });
        }
        return;
      }

      if (msgType === "stop") {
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
