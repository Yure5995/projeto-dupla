// Cliente das lições concluídas (M6-04, `GET /v1/lessons` e `PUT/DELETE /v1/lessons/:lesson/completion`).
// Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória.
import { call, type Result } from "../entries/client";
import { LESSON_KEYS, type LessonKey } from "./content";

export interface LessonProgress {
  lesson: LessonKey;
  /** Quando a pessoa concluiu; `null` se ainda não concluiu. */
  completedAt: string | null;
}

export interface LessonsClient {
  readonly mock: boolean;
  list(): Promise<Result<{ items: LessonProgress[] }>>;
  complete(lesson: LessonKey): Promise<Result<LessonProgress>>;
  uncomplete(lesson: LessonKey): Promise<Result<null>>;
}

export const httpLessonsClient: LessonsClient = {
  mock: false,
  list: () => call<{ items: LessonProgress[] }>("GET", "/lessons"),
  complete: (lesson) => call<LessonProgress>("PUT", `/lessons/${lesson}/completion`),
  uncomplete: (lesson) => call<null>("DELETE", `/lessons/${lesson}/completion`),
};

/** Mock em memória, um só para a lista e para a lição. Some ao recarregar a página. */
export function createMockLessonsClient(): LessonsClient {
  const done = new Map<LessonKey, string>();
  return {
    mock: true,
    async list() {
      return {
        ok: true,
        value: {
          items: LESSON_KEYS.map((lesson) => ({ lesson, completedAt: done.get(lesson) ?? null })),
        },
      };
    },
    async complete(lesson) {
      if (!done.has(lesson)) done.set(lesson, new Date().toISOString());
      return { ok: true, value: { lesson, completedAt: done.get(lesson) ?? null } };
    },
    async uncomplete(lesson) {
      done.delete(lesson);
      return { ok: true, value: null };
    },
  };
}

let mockClient: LessonsClient | undefined;

export function lessonsClient(): LessonsClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  if (useApi) return httpLessonsClient;
  mockClient ??= createMockLessonsClient();
  return mockClient;
}
