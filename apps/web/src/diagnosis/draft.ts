import { diagnosisCopy as text } from "./copy";

// Rascunho do diagnóstico (M2-13, M2-25): guardado só neste navegador até o diagnóstico ir para a API.
// Objetivo, prazo e etapa ficam no rascunho. Renda, gastos e dívidas são dados sensíveis e ficam em
// `answers.ts`, em outra chave, por menos tempo.
// `parseDraft` é pura para dar para testar sem depender do navegador.

export type Goal = keyof typeof text.goals;
export type Horizon = keyof typeof text.horizons;
export type Draft = {
  /** 1 objetivo, 2 prazo, 3 renda, 4 gastos fixos, 5 dívidas, 6 revisão, 7 concluído. */
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  goal: Goal | null;
  horizon: Horizon | null;
  startedAt: number;
  /** Primeiro envio: tentar de novo não muda o tempo medido (RF-DIA-08) nem o pedido à API. */
  completedAt: number | null;
  /** A API confirmou. Sem isso, o diagnóstico não está concluído. */
  sent: boolean;
};

export const draftKey = "rumo.diagnosis.draft.v1";
export const prefix = "rumo.diagnosis.";

export const emptyDraft = (now = Date.now()): Draft => ({
  step: 1,
  goal: null,
  horizon: null,
  startedAt: now,
  completedAt: null,
  sent: false,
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
  const sent = stored.sent === true && completedAt !== null;
  let step: Draft["step"] = 1;
  if (goal && stored.step !== 1) step = 2;
  if (goal && horizon && typeof stored.step === "number" && stored.step >= 3) {
    if (sent && stored.step === 7) step = 7;
    else step = ([3, 4, 5, 6] as const).find((known) => known === stored.step) ?? 3;
  }
  return { step, goal, horizon, startedAt: stored.startedAt, completedAt, sent };
}

/** Há um diagnóstico começado e não concluído neste navegador? Para oferecer a volta depois do login. */
export function hasOpenDiagnosis(): boolean {
  try {
    const draft = parseDraft(window.localStorage.getItem(draftKey));
    return draft !== null && draft.goal !== null && !draft.sent;
  } catch {
    return false;
  }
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
