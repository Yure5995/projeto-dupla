// Endereço e áudio de cada lição na web (M6-03). O texto (M6-02) fica em `copy.ts`.
import { lessonCopy, lessonKeys, type LessonKey, type LessonText } from "./copy";

/** Endereço da lição: `/licoes/<endereço>`. */
export const lessonSlugs: Record<LessonKey, string> = {
  interest: "juros",
  consortium: "consorcio",
  bid: "lance",
  financing: "financiamento",
  down_payment: "entrada",
};

/**
 * Arquivo de áudio em `apps/web/public` (ex.: `/licoes/audio/juros.mp3`), ou `null` enquanto ainda não
 * foi gravado. O áudio só é gravado depois que os dois aprovam o texto (M6-02).
 */
export const lessonAudio: Record<LessonKey, string | null> = {
  interest: null,
  consortium: null,
  bid: null,
  financing: null,
  down_payment: null,
};

export function lessonBySlug(slug: string): LessonKey | undefined {
  return lessonKeys.find((key) => lessonSlugs[key] === slug);
}

export function lessonText(key: LessonKey): LessonText {
  const lesson = lessonCopy.lessons.find((item) => item.key === key);
  if (!lesson) throw new Error(`Lição ${key} sem texto.`);
  return lesson;
}
