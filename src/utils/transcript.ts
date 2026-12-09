import type { TranscriptMessage } from "../types/tutor";

export interface LiveCaption {
  speaker: "user" | "tutor";
  text: string;
}

export const MAX_TRANSCRIPT_MESSAGES = 300;

export function appendTranscriptMessage(
  prev: TranscriptMessage[],
  message: TranscriptMessage
): TranscriptMessage[] {
  const next = [...prev, message];
  return next.length > MAX_TRANSCRIPT_MESSAGES
    ? next.slice(-MAX_TRANSCRIPT_MESSAGES)
    : next;
}

export function appendTranscriptChunk(
  prev: TranscriptMessage[],
  speaker: "user" | "tutor",
  chunkText: string,
  now = Date.now()
): TranscriptMessage[] {
  if (!chunkText) return prev;

  const last = prev[prev.length - 1];
  if (last && last.speaker === speaker && !last.isFinal) {
    const updated = [...prev];
    updated[updated.length - 1] = {
      ...last,
      text: last.text + chunkText,
    };
    return updated;
  }

  return appendTranscriptMessage(prev, {
    id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
    speaker,
    text: chunkText,
    timestamp: now,
    isFinal: false,
  });
}

export function updateLiveCaption(
  prev: LiveCaption | null,
  speaker: "user" | "tutor",
  chunkText: string
): LiveCaption | null {
  if (!chunkText) return prev;
  if (prev && prev.speaker === speaker) {
    return { speaker, text: (prev.text + chunkText).slice(-280) };
  }
  return { speaker, text: chunkText.slice(-280) };
}

export function finalizeOpenTranscripts(
  prev: TranscriptMessage[]
): TranscriptMessage[] {
  let changed = false;
  const next = prev.map((item) => {
    if (!item.isFinal) {
      changed = true;
      return { ...item, isFinal: true };
    }
    return item;
  });
  return changed ? next : prev;
}
