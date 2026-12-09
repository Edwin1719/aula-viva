import {
  InteractionStatus,
  type LiveServerMessage,
} from "@google/genai";

export type ClientEvent =
  | { type: "input_transcript"; text: string }
  | { type: "output_transcript"; text: string }
  | { type: "audio"; data: string; mimeType: string }
  | { type: "model_text"; text: string }
  | { type: "interrupted" }
  | { type: "turn_complete" }
  | { type: "interaction_status"; status: string };

export function mapLiveServerMessage(
  message: LiveServerMessage
): ClientEvent[] {
  const events: ClientEvent[] = [];
  const content = message.serverContent;
  if (!content) return events;

  if (content.inputTranscription?.text) {
    events.push({ type: "input_transcript", text: content.inputTranscription.text });
  }

  if (content.outputTranscription?.text) {
    events.push({
      type: "output_transcript",
      text: content.outputTranscription.text,
    });
  }

  for (const part of content.modelTurn?.parts ?? []) {
    if (part.inlineData?.data) {
      events.push({
        type: "audio",
        data: part.inlineData.data,
        mimeType: part.inlineData.mimeType ?? "audio/pcm;rate=24000",
      });
    }
    if (part.text && !part.thought) {
      events.push({ type: "model_text", text: part.text });
    }
  }

  if (content.interrupted) {
    events.push({ type: "interrupted" });
  }

  if (content.turnComplete) {
    events.push({ type: "turn_complete" });
  }

  if (
    content.interactionStatus === InteractionStatus.IN_PROGRESS ||
    content.interactionStatus === InteractionStatus.IDLE
  ) {
    events.push({
      type: "interaction_status",
      status: content.interactionStatus,
    });
  }

  return events;
}
