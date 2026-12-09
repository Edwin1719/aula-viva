import { describe, expect, it } from "vitest";
import {
  appendTranscriptChunk,
  appendTranscriptMessage,
  finalizeOpenTranscripts,
  MAX_TRANSCRIPT_MESSAGES,
  updateLiveCaption,
} from "../src/utils/transcript";
import type { TranscriptMessage } from "../src/types/tutor";

function openMessage(
  speaker: "user" | "tutor",
  text: string
): TranscriptMessage {
  return {
    id: "1-abc",
    speaker,
    text,
    timestamp: 1000,
    isFinal: false,
  };
}

describe("appendTranscriptChunk", () => {
  it("creates a new open message", () => {
    const next = appendTranscriptChunk([], "user", "Hola", 1000);

    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      speaker: "user",
      text: "Hola",
      timestamp: 1000,
      isFinal: false,
    });
    expect(next[0].id).toMatch(/^1000-/);
  });

  it("appends chunks to the last open message from the same speaker", () => {
    const previous = [openMessage("tutor", "La derivada")];
    const next = appendTranscriptChunk(previous, "tutor", " es 2x", 1001);

    expect(next).toHaveLength(1);
    expect(next[0].id).toBe("1-abc");
    expect(next[0].text).toBe("La derivada es 2x");
    expect(previous[0].text).toBe("La derivada");
  });

  it("starts a new message for another speaker or a finalized message", () => {
    const differentSpeaker = appendTranscriptChunk(
      [openMessage("user", "Hola")],
      "tutor",
      "Buenas"
    );
    expect(differentSpeaker).toHaveLength(2);
    expect(differentSpeaker[1].speaker).toBe("tutor");

    const finalized: TranscriptMessage[] = [
      { ...openMessage("user", "Hola"), isFinal: true },
    ];
    const afterFinal = appendTranscriptChunk(finalized, "user", "Otra vez");
    expect(afterFinal).toHaveLength(2);
    expect(afterFinal[1].text).toBe("Otra vez");
  });

  it("returns the same array for an empty chunk", () => {
    const previous = [openMessage("user", "Hola")];
    expect(appendTranscriptChunk(previous, "user", "")).toBe(previous);
  });
});

describe("appendTranscriptMessage", () => {
  it("keeps only the most recent messages", () => {
    let messages: TranscriptMessage[] = [];
    const total = MAX_TRANSCRIPT_MESSAGES + 5;

    for (let i = 0; i < total; i += 1) {
      messages = appendTranscriptMessage(messages, {
        id: String(i),
        speaker: "user",
        text: `mensaje ${i}`,
        timestamp: i,
        isFinal: true,
      });
    }

    expect(messages).toHaveLength(MAX_TRANSCRIPT_MESSAGES);
    expect(messages[0].text).toBe("mensaje 5");
    expect(messages[messages.length - 1].text).toBe(`mensaje ${total - 1}`);
  });
});

describe("updateLiveCaption", () => {
  it("creates and extends the caption for the same speaker", () => {
    const first = updateLiveCaption(null, "user", "Hola");
    expect(first).toEqual({ speaker: "user", text: "Hola" });

    const second = updateLiveCaption(first, "user", " mundo");
    expect(second).toEqual({ speaker: "user", text: "Hola mundo" });
  });

  it("resets the caption when the speaker changes", () => {
    expect(
      updateLiveCaption({ speaker: "user", text: "Hola" }, "tutor", "Buenas")
    ).toEqual({ speaker: "tutor", text: "Buenas" });
  });

  it("keeps only the last 280 characters", () => {
    const long = "a".repeat(300);
    const caption = updateLiveCaption(null, "tutor", long);
    expect(caption?.text).toHaveLength(280);
    expect(caption?.text).toBe("a".repeat(280));
  });

  it("returns the previous caption for an empty chunk", () => {
    const previous = { speaker: "user" as const, text: "Hola" };
    expect(updateLiveCaption(previous, "user", "")).toBe(previous);
  });
});

describe("finalizeOpenTranscripts", () => {
  it("marks every open message as final", () => {
    const previous = [
      openMessage("user", "Hola"),
      { ...openMessage("tutor", "Buenas"), isFinal: true },
      openMessage("tutor", "Sigue"),
    ];

    const next = finalizeOpenTranscripts(previous);

    expect(next.map((item) => item.isFinal)).toEqual([true, true, true]);
    expect(next[0].text).toBe("Hola");
    expect(previous[0].isFinal).toBe(false);
  });

  it("returns the same array when everything is already final", () => {
    const previous = [
      { ...openMessage("user", "Hola"), isFinal: true },
    ];
    expect(finalizeOpenTranscripts(previous)).toBe(previous);
  });
});
