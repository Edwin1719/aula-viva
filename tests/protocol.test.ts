import { describe, expect, it } from "vitest";
import {
  InteractionStatus,
  type LiveServerMessage,
} from "@google/genai";
import { mapLiveServerMessage } from "../server/protocol";

function message(serverContent: unknown): LiveServerMessage {
  return { serverContent } as unknown as LiveServerMessage;
}

describe("mapLiveServerMessage", () => {
  it("returns no events without server content", () => {
    expect(mapLiveServerMessage({} as LiveServerMessage)).toEqual([]);
    expect(mapLiveServerMessage(message(undefined))).toEqual([]);
  });

  it("maps input and output transcriptions", () => {
    expect(
      mapLiveServerMessage(
        message({
          inputTranscription: { text: "Hola" },
          outputTranscription: { text: "Buenas" },
        })
      )
    ).toEqual([
      { type: "input_transcript", text: "Hola" },
      { type: "output_transcript", text: "Buenas" },
    ]);
  });

  it("maps audio parts with default and explicit MIME types", () => {
    expect(
      mapLiveServerMessage(
        message({
          modelTurn: {
            parts: [
              { inlineData: { data: "AAA", mimeType: "audio/wav" } },
              { inlineData: { data: "BBB" } },
            ],
          },
        })
      )
    ).toEqual([
      { type: "audio", data: "AAA", mimeType: "audio/wav" },
      { type: "audio", data: "BBB", mimeType: "audio/pcm;rate=24000" },
    ]);
  });

  it("emits visible text but ignores thought text and empty parts", () => {
    expect(
      mapLiveServerMessage(
        message({
          modelTurn: {
            parts: [
              { text: "razonamiento interno", thought: true },
              { text: "respuesta visible" },
              { text: "" },
              { inlineData: { data: "" } },
            ],
          },
        })
      )
    ).toEqual([{ type: "model_text", text: "respuesta visible" }]);
  });

  it("maps interruption, turn completion and interaction status in order", () => {
    expect(
      mapLiveServerMessage(
        message({
          interrupted: true,
          turnComplete: true,
          interactionStatus: InteractionStatus.IN_PROGRESS,
        })
      )
    ).toEqual([
      { type: "interrupted" },
      { type: "turn_complete" },
      { type: "interaction_status", status: InteractionStatus.IN_PROGRESS },
    ]);
  });

  it("maps the idle interaction status", () => {
    expect(
      mapLiveServerMessage(
        message({ interactionStatus: InteractionStatus.IDLE })
      )
    ).toEqual([
      { type: "interaction_status", status: InteractionStatus.IDLE },
    ]);
  });

  it("ignores empty transcriptions and unknown interaction statuses", () => {
    expect(
      mapLiveServerMessage(
        message({
          inputTranscription: { text: "" },
          outputTranscription: { text: "" },
          interactionStatus: "UNKNOWN",
        })
      )
    ).toEqual([]);
  });
});
