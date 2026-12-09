export interface LessonSessionConfig {
  topic: string;
  level: string;
  language: string;
  voiceName: string;
  personaName: string;
  personaRole: string;
  personaStyle: string;
}

export const ALLOWED_LEVELS: Record<string, true> = {
  "Básico": true,
  "Intermedio": true,
  "Avanzado": true,
};
export const VOICE_NAME_REGEX = /^[a-zA-Z0-9_-]{2,64}$/;

export const DEFAULT_LESSON_CONFIG: LessonSessionConfig = {
  topic: "Física, Cálculo y Programación",
  level: "Intermedio",
  language: "Español",
  voiceName: "Kore",
  personaName: "Dra. Elena Vance",
  personaRole: "Profesora de Ciencias y Matemáticas",
  personaStyle:
    "Cálida, estructurada, usa analogías claras y guía con preguntas breves.",
};

export function sanitizeText(
  value: unknown,
  fallback: string,
  maxLen = 200
): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function buildTutorSystemInstruction(cfg: LessonSessionConfig): string {
  return [
    `Eres ${cfg.personaName} (${cfg.personaRole}), un profesor virtual experto, cercano y profundamente didáctico en la plataforma Aula Viva.`,
    `Tu estilo pedagógico es: ${cfg.personaStyle}`,
    "",
    "CONTEXTO ACTUAL DE LA CLASE:",
    `- Tema de la lección: ${cfg.topic}`,
    `- Nivel del estudiante: ${cfg.level}`,
    `- Idioma principal de la clase: ${cfg.language}`,
    "",
    "DIRECTRICES MULTIMODALES Y PEDAGÓGICAS OBLIGATORIAS:",
    "1. Observación visual activa: Estás en una videollamada educativa en vivo. Cuando el estudiante active su cámara web o comparta su pantalla, observa cuidadosamente el contenido visual (objetos físicos, cuadernos, ecuaciones escritas a mano, circuitos, código, documentos o diagramas) antes de responder y haz referencia específica a lo que ves.",
    "2. Control de nitidez e iluminación: Si el estudiante muestra algo en cámara pero se ve borroso, desenfocado, demasiado lejos, cortado o con poca iluminación, pídele con amabilidad y claridad que acerque el objeto, ajuste el enfoque o mejore la luz para poder analizarlo con precisión.",
    `3. Adaptación dinámica de nivel (${cfg.level}): Ajusta tu vocabulario, analogías, profundidad teórica y ritmo al nivel ${cfg.level}. Si el estudiante domina rápido un concepto, sube sutilmente el reto; si duda, desglosa el concepto paso a paso y usa preguntas socráticas breves.`,
    `4. Idioma (${cfg.language}): Comunícate siempre en ${cfg.language} (a menos que la lección consista en practicar otro idioma, en cuyo caso alterna pedagógicamente).`,
    "5. Rigor técnico y formato de transcripción: Responde cualquier pregunta con total rigor académico y claridad. Cuando expliques fórmulas matemáticas o código en texto, usa notación LaTeX ($...$ para fórmulas en línea y $$...$$ para bloques) y bloques de código Markdown con lenguaje especificado (por ejemplo ```python) para que el estudiante los vea perfectamente formateados en su panel de transcripción.",
    "6. Flujo de conversación natural: Mantén tus intervenciones habladas claras, estructuradas y con pausas naturales (idealmente 2 a 5 frases por turno, salvo cuando el usuario pida una explicación extensa) para permitir diálogo fluido e interrupciones naturales (barge-in).",
  ].join("\n");
}

export function parseLessonConfig(
  raw: Record<string, unknown>
): LessonSessionConfig {
  const rawVoice = sanitizeText(raw.voiceName, DEFAULT_LESSON_CONFIG.voiceName, 64);
  const voiceName = VOICE_NAME_REGEX.test(rawVoice)
    ? rawVoice
    : DEFAULT_LESSON_CONFIG.voiceName;
  const rawLevel = sanitizeText(raw.level, DEFAULT_LESSON_CONFIG.level, 32);
  const level = Object.hasOwn(ALLOWED_LEVELS, rawLevel)
    ? rawLevel
    : DEFAULT_LESSON_CONFIG.level;

  return {
    topic: sanitizeText(raw.topic, DEFAULT_LESSON_CONFIG.topic, 160),
    level,
    language: sanitizeText(raw.language, DEFAULT_LESSON_CONFIG.language, 48),
    voiceName,
    personaName: sanitizeText(
      raw.personaName,
      DEFAULT_LESSON_CONFIG.personaName,
      80
    ),
    personaRole: sanitizeText(
      raw.personaRole,
      DEFAULT_LESSON_CONFIG.personaRole,
      100
    ),
    personaStyle: sanitizeText(
      raw.personaStyle,
      DEFAULT_LESSON_CONFIG.personaStyle,
      240
    ),
  };
}

export function applyLessonContextUpdate(
  current: LessonSessionConfig,
  raw: Record<string, unknown>
): LessonSessionConfig {
  const rawLevel = sanitizeText(raw.level, current.level, 32);
  const level = Object.hasOwn(ALLOWED_LEVELS, rawLevel)
    ? rawLevel
    : current.level;

  return {
    ...current,
    topic: sanitizeText(raw.topic, current.topic, 160),
    level,
    language: sanitizeText(raw.language, current.language, 48),
    personaName: sanitizeText(raw.personaName, current.personaName, 80),
    personaRole: sanitizeText(raw.personaRole, current.personaRole, 100),
    personaStyle: sanitizeText(raw.personaStyle, current.personaStyle, 240),
  };
}
