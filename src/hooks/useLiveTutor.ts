import { useCallback, useEffect, useRef, useState } from "react";
import { TUTOR_PERSONAS } from "../data/personas";
import type {
  LessonConfig,
  LipSyncAudio,
  TranscriptMessage,
  TutorAvatarState,
  VisualSourceMode,
} from "../types/tutor";
import {
  computeRms,
  float32ToBase64Pcm16,
  LiveAudioPlayer,
} from "../utils/audio";
import {
  appendTranscriptChunk,
  appendTranscriptMessage,
  finalizeOpenTranscripts as finalizeAllOpenTranscripts,
  updateLiveCaption,
} from "../utils/transcript";

// The UI transitions run at 75-150 ms, so ~15 fps of state updates is enough.
const VISUAL_PUBLISH_INTERVAL_MS = 66;

interface ServerWsMessage {
  type: string;
  data?: string;
  text?: string;
  message?: string;
  status?: string;
}

export function useLiveTutor(initialConfig: LessonConfig) {
  const [config, setConfig] = useState<LessonConfig>(initialConfig);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [visualMode, setVisualMode] = useState<VisualSourceMode>("off");
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeCameraIndex, setActiveCameraIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [liveCaption, setLiveCaption] = useState<{
    speaker: "user" | "tutor";
    text: string;
  } | null>(null);
  const [avatarState, setAvatarState] = useState<TutorAvatarState>("idle");
  const [outputLevel, setOutputLevel] = useState(0);
  const [outputBars, setOutputBars] = useState<number[]>(() =>
    new Array(16).fill(0)
  );
  const [micLevel, setMicLevel] = useState(0);
  const [isObservingPulse, setIsObservingPulse] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [mediaStreamVersion, setMediaStreamVersion] = useState(0);
  const [lipSyncAudio, setLipSyncAudio] = useState<LipSyncAudio | null>(null);

  // Refs for WebSocket, audio/video streams, and state accessed inside callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const [player] = useState(() => new LiveAudioPlayer());
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const observeTimeoutRef = useRef<number | null>(null);

  const isMutedRef = useRef(isMuted);
  const isConnectedRef = useRef(isConnected);
  const isConnectingRef = useRef(isConnecting);
  const isAudioPausedRef = useRef(isAudioPaused);
  const visualModeRef = useRef(visualMode);
  const configRef = useRef(config);
  const isThinkingRef = useRef(false);
  const micLevelRef = useRef(0);
  const publishedMetricsRef = useRef({
    mic: 0,
    avatarState: "idle" as TutorAvatarState,
    playing: false,
  });

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    isConnectingRef.current = isConnecting;
  }, [isConnecting]);

  useEffect(() => {
    isAudioPausedRef.current = isAudioPaused;
  }, [isAudioPaused]);

  useEffect(() => {
    visualModeRef.current = visualMode;
  }, [visualMode]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const appendOrUpdateTranscript = useCallback(
    (speaker: "user" | "tutor", chunkText: string) => {
      if (!chunkText) return;
      setTranscript((prev) => appendTranscriptChunk(prev, speaker, chunkText));
      setLiveCaption((prev) => updateLiveCaption(prev, speaker, chunkText));
    },
    []
  );

  const finalizeOpenTranscripts = useCallback(() => {
    setTranscript(finalizeAllOpenTranscripts);
  }, []);

  const triggerObservePulse = useCallback(() => {
    setIsObservingPulse(true);
    if (observeTimeoutRef.current) {
      window.clearTimeout(observeTimeoutRef.current);
    }
    observeTimeoutRef.current = window.setTimeout(() => {
      setIsObservingPulse(false);
    }, 1500);
  }, []);

  const stopVisualCapture = useCallback(() => {
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setVisualMode("off");
    setMediaStreamVersion((v) => v + 1);
  }, []);

  const stopMicCapture = useCallback(async () => {
    if (micProcessorRef.current) {
      micProcessorRef.current.disconnect();
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    // Detach before awaiting so a session started meanwhile keeps its context.
    const micContext = micCtxRef.current;
    micCtxRef.current = null;
    micLevelRef.current = 0;
    setMicLevel(0);
    if (micContext && micContext.state !== "closed") {
      await micContext.close();
    }
  }, []);

  const captureFrameBase64 = useCallback(
    (maxWidth: number, quality: number): { base64: string; dataUrl: string } | null => {
      const videoEl = previewVideoRef.current;
      if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
        return null;
      }

      const scale = Math.min(1, maxWidth / videoEl.videoWidth);
      const targetW = Math.max(1, Math.round(videoEl.videoWidth * scale));
      const targetH = Math.max(1, Math.round(videoEl.videoHeight * scale));

      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement("canvas");
      }
      const canvas = captureCanvasRef.current;
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(videoEl, 0, 0, targetW, targetH);

      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx === -1) return null;
      return { base64: dataUrl.slice(commaIdx + 1), dataUrl };
    },
    []
  );

  const startFrameStreamer = useCallback(() => {
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
    }
    // Maximum 1 FPS per Gemini Live API guidelines
    frameIntervalRef.current = window.setInterval(() => {
      const ws = wsRef.current;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        !isConnectedRef.current ||
        visualModeRef.current === "off"
      ) {
        return;
      }
      const frame = captureFrameBase64(768, 0.72);
      if (frame) {
        ws.send(JSON.stringify({ type: "video", data: frame.base64 }));
      }
    }, 1000);
  }, [captureFrameBase64]);

  const attachPreviewStream = useCallback((el: HTMLVideoElement | null) => {
    previewVideoRef.current = el;
    if (el && videoStreamRef.current) {
      el.srcObject = videoStreamRef.current;
      el.play().catch(() => {
        // Autoplay handled by muted attribute
      });
    }
  }, []);

  const refreshCameraList = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === "videoinput");
      setAvailableCameras(cams);
      return cams;
    } catch {
      return [];
    }
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      setErrorMsg(null);
      stopVisualCapture();
      try {
        const videoConstraints: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        videoStreamRef.current = stream;
        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = stream;
          await previewVideoRef.current.play().catch(() => {});
        }
        setVisualMode("camera");
        setMediaStreamVersion((v) => v + 1);
        startFrameStreamer();
        await refreshCameraList();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "No se pudo acceder a la cámara web.";
        setErrorMsg(`Cámara: ${msg}`);
        setVisualMode("off");
      }
    },
    [refreshCameraList, startFrameStreamer, stopVisualCapture]
  );

  const switchCamera = useCallback(async () => {
    const cams =
      availableCameras.length > 0 ? availableCameras : await refreshCameraList();
    if (cams.length <= 1) return;
    const nextIdx = (activeCameraIndex + 1) % cams.length;
    setActiveCameraIndex(nextIdx);
    await startCamera(cams[nextIdx].deviceId);
  }, [activeCameraIndex, availableCameras, refreshCameraList, startCamera]);

  const startScreenShare = useCallback(async () => {
    setErrorMsg(null);
    stopVisualCapture();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { max: 15 },
        },
        audio: false,
      });

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopVisualCapture();
        };
      }

      videoStreamRef.current = stream;
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        await previewVideoRef.current.play().catch(() => {});
      }
      setVisualMode("screen");
      setMediaStreamVersion((v) => v + 1);
      startFrameStreamer();
      triggerObservePulse();
    } catch (err) {
      if (err instanceof Error && err.name === "NotAllowedError") {
        // User canceled screen share picker
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo compartir la pantalla.";
      setErrorMsg(`Pantalla: ${msg}`);
      setVisualMode("off");
    }
  }, [startFrameStreamer, stopVisualCapture, triggerObservePulse]);

  const setVisualSource = useCallback(
    async (mode: VisualSourceMode) => {
      if (mode === "off") {
        stopVisualCapture();
      } else if (mode === "camera") {
        await startCamera();
      } else if (mode === "screen") {
        await startScreenShare();
      }
    },
    [startCamera, startScreenShare, stopVisualCapture]
  );

  const startMicCapture = useCallback(async () => {
    await stopMicCapture();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });

    micStreamRef.current = stream;
    const audioCtx = new AudioContext({ sampleRate: 16000 });
    micCtxRef.current = audioCtx;
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    const source = audioCtx.createMediaStreamSource(stream);
    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    micProcessorRef.current = processor;

    // Silent sink node so ScriptProcessor fires without echoing mic back to speakers
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioCtx.destination);

    processor.onaudioprocess = (event) => {
      const channelData = event.inputBuffer.getChannelData(0);
      if (isMutedRef.current) {
        micLevelRef.current = 0;
        return;
      }

      const rms = computeRms(channelData);
      micLevelRef.current = rms;

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && isConnectedRef.current) {
        const base64 = float32ToBase64Pcm16(channelData);
        ws.send(JSON.stringify({ type: "audio", data: base64 }));
      }
    };
  }, [stopMicCapture]);

  const stopSession = useCallback(async () => {
    isThinkingRef.current = false;
    setIsConnecting(false);
    setIsConnected(false);
    setIsAudioPaused(false);
    setLiveCaption(null);
    finalizeOpenTranscripts();

    await player.setPaused(false);
    player.interrupt();
    await stopMicCapture();

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // Ignore teardown errors
      }
      wsRef.current = null;
    }

    setAvatarState("idle");
  }, [finalizeOpenTranscripts, stopMicCapture]);

  // Single teardown for a live session that ends without the user stopping it.
  // Ignores sockets already replaced by a newer session.
  const endLiveSession = useCallback(
    (ws: WebSocket) => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      setIsConnecting(false);
      setIsConnected(false);
      setIsAudioPaused(false);
      isThinkingRef.current = false;
      finalizeOpenTranscripts();
      player.interrupt();
      void player.setPaused(false);
      void stopMicCapture();
      try {
        ws.close();
      } catch {
        // Ignore teardown errors
      }
    },
    [finalizeOpenTranscripts, stopMicCapture]
  );

  const startSession = useCallback(
    async (overrideConfig?: LessonConfig) => {
      const targetConfig = overrideConfig ?? configRef.current;
      setErrorMsg(null);
      setIsConnecting(true);
      setIsAudioPaused(false);
      setSessionSeconds(0);
      const audioContext = await player.ensureContext();
      await player.setPaused(false);

      const stream = player.getMediaStream();
      if (stream) {
        setLipSyncAudio((prev) =>
          prev?.audioContext === audioContext && prev.stream === stream
            ? prev
            : { audioContext, stream }
        );
      }

      try {
        await startMicCapture();
      } catch (err) {
        setIsConnecting(false);
        const msg =
          err instanceof Error
            ? err.message
            : "Permiso de micrófono requerido para la clase en vivo.";
        setErrorMsg(`Micrófono: ${msg}`);
        return;
      }

      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }
      wsRef.current = null;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live`);
      wsRef.current = ws;

      const persona =
        TUTOR_PERSONAS.find((p) => p.id === targetConfig.personaId) ??
        TUTOR_PERSONAS[0];

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            config: {
              topic: targetConfig.topic,
              level: targetConfig.level,
              language: targetConfig.language,
              voiceName: targetConfig.voiceName,
              personaName: persona.name,
              personaRole: persona.role,
              personaStyle: persona.systemStyle,
            },
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerWsMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case "ready": {
            setIsConnecting(false);
            setIsConnected(true);
            isThinkingRef.current = true;
            // Send an initial frame right away if camera/screen is already active
            if (visualModeRef.current !== "off") {
              const frame = captureFrameBase64(768, 0.72);
              if (frame && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "video", data: frame.base64 }));
              }
            }
            break;
          }
          case "audio": {
            if (msg.data) {
              isThinkingRef.current = false;
              void player.enqueuePcm24k(msg.data);
            }
            break;
          }
          case "input_transcript": {
            if (msg.text) {
              appendOrUpdateTranscript("user", msg.text);
            }
            break;
          }
          case "output_transcript": {
            if (msg.text) {
              isThinkingRef.current = false;
              appendOrUpdateTranscript("tutor", msg.text);
            }
            break;
          }
          case "model_text": {
            if (msg.text) {
              isThinkingRef.current = false;
              appendOrUpdateTranscript("tutor", msg.text);
            }
            break;
          }
          case "interrupted": {
            player.interrupt();
            isThinkingRef.current = false;
            finalizeOpenTranscripts();
            break;
          }
          case "turn_complete": {
            isThinkingRef.current = false;
            finalizeOpenTranscripts();
            break;
          }
          case "interaction_status": {
            isThinkingRef.current = msg.status === "IN_PROGRESS";
            break;
          }
          case "error": {
            setIsConnecting(false);
            isThinkingRef.current = false;
            setErrorMsg(msg.message || "Error en la conexión con Gemini Live.");
            break;
          }
          case "session_closed": {
            endLiveSession(ws);
            break;
          }
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setErrorMsg("No se pudo establecer la conexión WebSocket con el servidor.");
        endLiveSession(ws);
      };

      ws.onclose = () => {
        endLiveSession(ws);
      };
    },
    [
      appendOrUpdateTranscript,
      captureFrameBase64,
      endLiveSession,
      finalizeOpenTranscripts,
      startMicCapture,
    ]
  );

  const updateLessonConfig = useCallback(
    async (partial: Partial<LessonConfig>) => {
      const prev = configRef.current;
      const next: LessonConfig = { ...prev, ...partial };
      setConfig(next);
      configRef.current = next;

      if (!isConnectedRef.current || !wsRef.current) return;

      // If the user switched voice during an active call, reconnect cleanly with the new voice
      if (partial.voiceName && partial.voiceName !== prev.voiceName) {
        await stopSession();
        await startSession(next);
        return;
      }

      const persona =
        TUTOR_PERSONAS.find((p) => p.id === next.personaId) ?? TUTOR_PERSONAS[0];

      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "update_context",
            config: {
              topic: next.topic,
              level: next.level,
              language: next.language,
              personaName: persona.name,
              personaRole: persona.role,
              personaStyle: persona.systemStyle,
            },
          })
        );
      }
    },
    [startSession, stopSession]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (micStreamRef.current) {
        for (const track of micStreamRef.current.getAudioTracks()) {
          track.enabled = !next;
        }
      }
      return next;
    });
  }, []);

  const toggleAudioPause = useCallback(async () => {
    const next = !isAudioPausedRef.current;
    setIsAudioPaused(next);
    await player.setPaused(next);
  }, []);

  const sendTextMessage = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !isConnectedRef.current) {
        setErrorMsg("Inicia la clase en vivo para enviar mensajes al profesor.");
        return;
      }
      finalizeOpenTranscripts();
      setTranscript((prev) =>
        appendTranscriptMessage(prev, {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker: "user",
          text,
          timestamp: Date.now(),
          isFinal: true,
        })
      );
      isThinkingRef.current = true;
      wsRef.current.send(JSON.stringify({ type: "text", text }));
    },
    [finalizeOpenTranscripts]
  );

  const captureHdSnapshot = useCallback(
    (customPrompt?: string) => {
      if (visualModeRef.current === "off") {
        setErrorMsg("Activa la cámara o comparte pantalla antes de capturar una instantánea.");
        return;
      }
      const frame = captureFrameBase64(1280, 0.92);
      if (!frame) {
        setErrorMsg("La fuente de video aún se está inicializando.");
        return;
      }
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !isConnectedRef.current) {
        setErrorMsg("Inicia la clase en vivo para enviar capturas al profesor.");
        return;
      }

      triggerObservePulse();
      finalizeOpenTranscripts();

      const promptText =
        customPrompt?.trim() ||
        "Acabo de capturar una instantánea de alta resolución. Obsérvala con detalle, verifica si se lee con nitidez y ayúdame con ella.";

      setTranscript((prev) =>
        appendTranscriptMessage(prev, {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          speaker: "user",
          text: promptText,
          timestamp: Date.now(),
          isFinal: true,
          snapshotDataUrl: frame.dataUrl,
        })
      );

      isThinkingRef.current = true;
      wsRef.current.send(
        JSON.stringify({
          type: "snapshot",
          data: frame.base64,
          prompt: promptText,
        })
      );
    },
    [captureFrameBase64, finalizeOpenTranscripts, triggerObservePulse]
  );

  // Session duration clock
  useEffect(() => {
    if (!isConnected) return;
    const timer = window.setInterval(() => {
      setSessionSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isConnected]);

  // Audio amplitude & avatar state loop, publishing at ~15 fps and skipping
  // no-op updates so idle sessions do not re-render the tree at all.
  useEffect(() => {
    let active = true;
    let lastPublish = 0;
    const tick = (now: number) => {
      if (!active) return;

      if (now - lastPublish >= VISUAL_PUBLISH_INTERVAL_MS) {
        lastPublish = now;
        const metrics = player.getOutputMetrics();
        const published = publishedMetricsRef.current;

        if (metrics.isPlaying || published.playing) {
          published.playing = metrics.isPlaying;
          setOutputLevel(metrics.level);
          setOutputBars(metrics.bars);
        }

        const mic = micLevelRef.current;
        if (mic !== published.mic) {
          published.mic = mic;
          setMicLevel(mic);
        }

        let nextState: TutorAvatarState = "listening";
        if (isConnectingRef.current) {
          nextState = "connecting";
        } else if (!isConnectedRef.current) {
          nextState = "idle";
        } else if (isAudioPausedRef.current) {
          nextState = "paused";
        } else if (metrics.isPlaying) {
          nextState = "speaking";
        } else if (isObservingPulse) {
          nextState = "observing";
        } else if (isThinkingRef.current) {
          nextState = "thinking";
        } else if (!isMutedRef.current && mic > 0.08) {
          nextState = "listening";
        } else if (visualModeRef.current !== "off") {
          nextState = "observing";
        }

        if (nextState !== published.avatarState) {
          published.avatarState = nextState;
          setAvatarState(nextState);
        }
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [isObservingPulse]);

  const clearError = useCallback(() => setErrorMsg(null), []);
  const clearTranscript = useCallback(() => setTranscript([]), []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopVisualCapture();
      void stopMicCapture();
      void player.dispose();
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [stopMicCapture, stopVisualCapture]);

  return {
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
  };
}
