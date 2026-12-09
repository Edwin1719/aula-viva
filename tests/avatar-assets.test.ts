import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TUTOR_PERSONAS } from "../src/data/personas";

function readGlbJson(filePath: string): Record<string, any> {
  const fd = openSync(filePath, "r");
  try {
    const header = Buffer.alloc(20);
    readSync(fd, header, 0, header.length, 0);
    const jsonLength = header.readUInt32LE(12);
    const jsonChunk = Buffer.alloc(jsonLength);
    readSync(fd, jsonChunk, 0, jsonLength, 20);
    return JSON.parse(jsonChunk.toString("utf8")) as Record<string, any>;
  } finally {
    closeSync(fd);
  }
}

function expressionNames(json: Record<string, any>): string[] {
  const vrm0 = json.extensions?.VRM;
  if (vrm0) {
    const groups = vrm0.blendShapeMaster?.blendShapeGroups ?? [];
    return groups
      .map((group: Record<string, any>) => group.presetName || group.name)
      .filter(Boolean);
  }

  return Object.keys(json.extensions?.VRMC_vrm?.expressions?.preset ?? {});
}

function boneCount(json: Record<string, any>): number {
  const vrm0 = json.extensions?.VRM;
  if (vrm0) return vrm0.humanoid?.humanBones?.length ?? 0;

  return Object.keys(
    json.extensions?.VRMC_vrm?.humanoid?.humanBones ?? {}
  ).length;
}

describe("avatar assets", () => {
  for (const persona of TUTOR_PERSONAS.filter((item) => item.avatarModelUrl)) {
    it(`${persona.id} has a VRM with lip-sync expressions`, () => {
      const url = persona.avatarModelUrl as string;

      const filePath = resolve("public", url.replace(/^\//, ""));
      expect(existsSync(filePath)).toBe(true);

      const json = readGlbJson(filePath);
      const isVrm0 = Boolean(json.extensions?.VRM);
      const requiredExpressions = isVrm0
        ? ["a", "i", "u", "e", "o", "blink"]
        : ["aa", "ih", "ou", "ee", "oh", "blink"];

      expect(isVrm0).toBe(true);
      expect(json.extensions?.VRM?.meta?.author).toBe("Microsoft Rocketbox");

      expect(expressionNames(json)).toEqual(
        expect.arrayContaining(requiredExpressions)
      );
      expect(boneCount(json)).toBeGreaterThan(20);
    });
  }

  it("keeps the Rocketbox license attribution", () => {
    expect(existsSync(resolve("public/avatars/Rocketbox-LICENSE.md"))).toBe(
      true
    );
  });
});

describe("2D avatar assets", () => {
  for (const persona of TUTOR_PERSONAS.filter((item) => item.avatarImageUrl)) {
    it(`${persona.id} has a WebP portrait`, () => {
      const url = persona.avatarImageUrl as string;
      const filePath = resolve("public", url.replace(/^\//, ""));

      expect(existsSync(filePath)).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(20_000);

      const header = readFileSync(filePath).subarray(0, 12);
      expect(header.toString("ascii", 0, 4)).toBe("RIFF");
      expect(header.toString("ascii", 8, 12)).toBe("WEBP");
    });
  }
});
