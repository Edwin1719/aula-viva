import { describe, expect, it } from "vitest";
import {
  DEFAULT_LESSON_CONFIG,
  applyLessonContextUpdate,
  buildTutorSystemInstruction,
  parseLessonConfig,
  sanitizeText,
} from "../server/lesson-config";

describe("sanitizeText", () => {
  it("trims, rejects empty values and enforces the maximum length", () => {
    expect(sanitizeText("  Cálculo  ", "fallback", 20)).toBe("Cálculo");
    expect(sanitizeText("   ", "fallback", 20)).toBe("fallback");
    expect(sanitizeText(42, "fallback", 20)).toBe("fallback");
    expect(sanitizeText("a".repeat(30), "fallback", 10)).toHaveLength(10);
  });
});

describe("parseLessonConfig", () => {
  it("returns the defaults when no config is provided", () => {
    expect(parseLessonConfig({})).toEqual(DEFAULT_LESSON_CONFIG);
  });

  it("keeps valid values", () => {
    const config = parseLessonConfig({
      topic: "Álgebra lineal",
      level: "Avanzado",
      language: "English",
      voiceName: "Puck",
      personaName: "Prof. Mateo",
      personaRole: "Programación",
      personaStyle: "Directo y práctico",
    });

    expect(config).toEqual({
      topic: "Álgebra lineal",
      level: "Avanzado",
      language: "English",
      voiceName: "Puck",
      personaName: "Prof. Mateo",
      personaRole: "Programación",
      personaStyle: "Directo y práctico",
    });
  });

  it("rejects an unknown level and an invalid voice", () => {
    const config = parseLessonConfig({
      level: "Experto",
      voiceName: "voz con espacios!",
    });

    expect(config.level).toBe("Intermedio");
    expect(config.voiceName).toBe("Kore");
  });

  it("does not accept prototype keys as a level", () => {
    expect(parseLessonConfig({ level: "__proto__" }).level).toBe("Intermedio");
  });

  it("accepts custom voice identifiers allowed by Gemini", () => {
    expect(parseLessonConfig({ voiceName: "custom_voice-1" }).voiceName).toBe(
      "custom_voice-1"
    );
    expect(parseLessonConfig({ voiceName: "ok" }).voiceName).toBe("ok");
  });

  it("enforces per-field length limits", () => {
    const config = parseLessonConfig({
      topic: "t".repeat(200),
      language: "l".repeat(80),
      personaStyle: "s".repeat(400),
    });

    expect(config.topic).toHaveLength(160);
    expect(config.language).toHaveLength(48);
    expect(config.personaStyle).toHaveLength(240);
  });
});

describe("applyLessonContextUpdate", () => {
  const current = parseLessonConfig({
    topic: "Cálculo",
    level: "Básico",
    language: "Español",
    voiceName: "Aoede",
    personaName: "Dra. Elena",
  });

  it("updates only the provided fields and preserves the rest", () => {
    const next = applyLessonContextUpdate(current, { topic: "Integrales" });

    expect(next.topic).toBe("Integrales");
    expect(next.level).toBe("Básico");
    expect(next.language).toBe("Español");
    expect(next.voiceName).toBe("Aoede");
    expect(next.personaName).toBe("Dra. Elena");
  });

  it("ignores an invalid level and keeps the current one", () => {
    const next = applyLessonContextUpdate(current, { level: "Experto" });
    expect(next.level).toBe("Básico");
  });

  it("does not change the voice or mutate the current config", () => {
    const next = applyLessonContextUpdate(current, {
      voiceName: "Puck",
      language: "English",
    });

    expect(next.voiceName).toBe("Aoede");
    expect(next.language).toBe("English");
    expect(current.language).toBe("Español");
    expect(next).not.toBe(current);
  });
});

describe("buildTutorSystemInstruction", () => {
  it("includes the lesson context, persona and format requirements", () => {
    const prompt = buildTutorSystemInstruction(
      parseLessonConfig({
        topic: "Derivadas",
        level: "Avanzado",
        language: "Español",
        personaName: "Dra. Elena Vance",
        personaRole: "Profesora de Cálculo",
      })
    );

    expect(prompt).toContain("Eres Dra. Elena Vance");
    expect(prompt).toContain("Profesora de Cálculo");
    expect(prompt).toContain("Tema de la lección: Derivadas");
    expect(prompt).toContain("Nivel del estudiante: Avanzado");
    expect(prompt).toContain("Idioma principal de la clase: Español");
    expect(prompt).toContain("LaTeX");
    expect(prompt).toContain("barge-in");
  });
});
