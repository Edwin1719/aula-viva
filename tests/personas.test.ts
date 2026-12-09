import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LESSON_LANGUAGES,
  QUICK_TOPICS,
  TUTOR_PERSONAS,
  VOICE_OPTIONS,
} from "../src/data/personas";
import { getPersonaInitials } from "../src/utils/persona";

const EXPECTED_AVATAR_BY_PERSONA: Record<string, string> = {
  elena: "/avatars/elena.vrm",
  mateo: "/avatars/mateo.vrm",
  clara: "/avatars/clara.vrm",
  sebastian: "/avatars/sebastian.vrm",
};

const EXPECTED_IMAGE_BY_PERSONA: Record<string, string> = {
  edwin: "/avatars/edwin.webp",
};

describe("TUTOR_PERSONAS", () => {
  it("has unique ids", () => {
    const ids = TUTOR_PERSONAS.map((persona) => persona.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("uses voices that exist in the voice selector", () => {
    const voiceIds = new Set(VOICE_OPTIONS.map((voice) => voice.id));
    for (const persona of TUTOR_PERSONAS) {
      expect(voiceIds.has(persona.defaultVoice)).toBe(true);
    }
  });

  it("gives every persona exactly one distinct avatar asset", () => {
    const assetUrls = new Set<string>();

    for (const persona of TUTOR_PERSONAS) {
      const modelUrl = persona.avatarModelUrl;
      const imageUrl = persona.avatarImageUrl;
      expect(Boolean(modelUrl) !== Boolean(imageUrl)).toBe(true);

      const url = (modelUrl ?? imageUrl) as string;
      expect(existsSync(resolve("public", url.replace(/^\//, "")))).toBe(true);

      if (modelUrl) {
        expect(modelUrl).toBe(EXPECTED_AVATAR_BY_PERSONA[persona.id]);
      } else {
        expect(imageUrl).toBe(EXPECTED_IMAGE_BY_PERSONA[persona.id]);
      }

      expect(persona).not.toHaveProperty("avatarUrl");
      expect(assetUrls.has(url)).toBe(false);
      assetUrls.add(url);
    }

    expect(assetUrls.size).toBe(TUTOR_PERSONAS.length);
  });

  it("has the content required to render a full persona", () => {
    for (const persona of TUTOR_PERSONAS) {
      expect(persona.name.trim()).not.toBe("");
      expect(persona.role.trim()).not.toBe("");
      expect(persona.styleDescription.trim()).not.toBe("");
      expect(persona.systemStyle.trim()).not.toBe("");
      expect(persona.suggestedTopics.length).toBeGreaterThan(0);
      expect(persona.accentColor).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });
});

describe("getPersonaInitials", () => {
  it("removes academic titles and uses two initials", () => {
    expect(getPersonaInitials("Dra. Elena Vance")).toBe("EV");
    expect(getPersonaInitials("Prof. Mateo Solís")).toBe("MS");
    expect(getPersonaInitials("Profa. Clara Moreau")).toBe("CM");
    expect(getPersonaInitials("Dr. Sebastián Thorne")).toBe("ST");
  });

  it("handles a single name and empty input", () => {
    expect(getPersonaInitials("Elena")).toBe("E");
    expect(getPersonaInitials("   ")).toBe("?");
  });
});

describe("lesson options", () => {
  it("offers Spanish and English without duplicates", () => {
    expect(LESSON_LANGUAGES).toContain("Español");
    expect(LESSON_LANGUAGES).toContain("English");
    expect(new Set(LESSON_LANGUAGES).size).toBe(LESSON_LANGUAGES.length);
  });

  it("has unique quick topics", () => {
    expect(QUICK_TOPICS.length).toBeGreaterThan(0);
    expect(new Set(QUICK_TOPICS).size).toBe(QUICK_TOPICS.length);
  });
});
