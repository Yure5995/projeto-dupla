import { diagnosisCopy as text } from "./copy";

// Rascunho do diagnóstico (M2-13): guardado só neste navegador até o diagnóstico ir para a API (#46).
// `parseDraft` é pura para dar para testar sem depender do navegador.

export type Goal = keyof typeof text.goals;
export type Horizon = keyof typeof text.horizons;
export type Draft = {
  step: 1 | 2 | 3 | 4;
  goal: Goal | null;
  horizon: Horizon | null;
  startedAt: number;
  /** Primeira conclusão: editar depois não muda o tempo medido (RF-DIA-08). */
  completedAt: number | null;
};

export const draftKey = "rumo.diagnosis.draft.v1";
const prefix = "rumo.diagnosis.";

export const emptyDraft = (now = Date.now()): Draft => ({
  step: 1,
  goal: null,
  horizon: null,
  startedAt: now,
  completedAt: null,
});

/** Lê o rascunho guardado. Texto estragado ou com valores desconhecidos volta ao começo, sem quebrar a tela. */
export function parseDraft(raw: string | null): Draft | null {
  if (raw === null) return null;
  let stored: Partial<Draft> | null;
  try {
    stored = JSON.parse(raw) as Partial<Draft> | null;
  } catch {
    return null;
  }
  if (!stored || typeof stored !== "object") return null;
  if (typeof stored.startedAt !== "number" || !Number.isFinite(stored.startedAt)) return null;
  const goal =
    typeof stored.goal === "string" && Object.hasOwn(text.goals, stored.goal) ? stored.goal : null;
  const horizon =
    typeof stored.horizon === "string" && Object.hasOwn(text.horizons, stored.horizon)
      ? stored.horizon
      : null;
  const completedAt =
    typeof stored.completedAt === "number" && stored.completedAt >= stored.startedAt
      ? stored.completedAt
      : null;
  let step: Draft["step"] = 1;
  if (goal && stored.step !== 1) step = 2;
  if (goal && horizon && (stored.step === 3 || stored.step === 4)) {
    step = stored.step === 4 && completedAt !== null ? 4 : 3;
  }
  return { step, goal, horizon, startedAt: stored.startedAt, completedAt };
}

/** Apaga o rascunho ao sair da conta, para não ficar em aparelho compartilhado. */
export function clearDiagnosisDraft(): void {
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, i) =>
      window.localStorage.key(i),
    );
    for (const key of keys) if (key?.startsWith(prefix)) window.localStorage.removeItem(key);
  } catch {
    // Sem acesso ao armazenamento, não há rascunho para apagar.
  }
}
