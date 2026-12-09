import { describe, expect, it } from "vitest";
import {
  computeRms,
  float32ToBase64Pcm16,
} from "../src/utils/audio";

function decodePcm16(base64: string): number[] {
  const bytes = Buffer.from(base64, "base64");
  const samples: number[] = [];
  for (let i = 0; i < bytes.length; i += 2) {
    samples.push(bytes.readInt16LE(i));
  }
  return samples;
}

describe("computeRms", () => {
  it("returns 0 for empty or silent input", () => {
    expect(computeRms(new Float32Array([]))).toBe(0);
    expect(computeRms(new Float32Array([0, 0, 0]))).toBe(0);
  });

  it("scales the RMS and caps it at 1", () => {
    expect(computeRms(new Float32Array([0.1, 0.1]))).toBeCloseTo(0.42, 5);
    expect(computeRms(new Float32Array([0.2]))).toBeCloseTo(0.84, 5);
    expect(computeRms(new Float32Array([1, -1]))).toBe(1);
  });
});

describe("float32ToBase64Pcm16", () => {
  it("returns an empty string for empty input", () => {
    expect(float32ToBase64Pcm16(new Float32Array([]))).toBe("");
  });

  it("encodes little-endian signed 16-bit PCM", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2]);
    expect(decodePcm16(float32ToBase64Pcm16(samples))).toEqual([
      0, 16383, -16384, 32767, -32768, 32767, -32768,
    ]);
  });

  it("writes two bytes per sample", () => {
    const encoded = float32ToBase64Pcm16(new Float32Array([0.25, -0.25]));
    expect(Buffer.from(encoded, "base64")).toHaveLength(4);
  });
});
