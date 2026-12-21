// Cliente do Índice Rumo (M6-09, `GET /v1/index`). Mesmo jeito dos outros clientes: em produção é sempre
// a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, monta um exemplo com a própria conta do motor, para a
// prévia seguir as mesmas regras da nota de verdade.
import { rumoIndex } from "@rumo/motor";
import type { RumoIndex } from "@rumo/motor";
import { civilDateSchema } from "@rumo/tipos";
import { call, type Result } from "../entries/client";

/** O que a rota devolve: o resultado do motor e o dia usado na conta, em São Paulo. */
export type RumoIndexView = RumoIndex & { today: string };

export const indexApiOn = () =>
  process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";

function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function addDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return civilDateSchema.parse(
    new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10),
  );
}

/** Exemplo: lança quase toda semana, atrasou uma conta, passou de um limite e ainda não tem meta. */
export function mockIndex(today = todayIso(), usedDays = 60): RumoIndexView {
  const day = civilDateSchema.parse(today);
  const index = rumoIndex({
    today: day,
    trackingSince: addDays(today, -usedDays),
    entryDays: [addDays(today, -1), addDays(today, -9), addDays(today, -16)],
    budgets: [{ level: "ok" }, { level: "warning" }, { level: "ok" }, { level: "exceeded" }],
    bills: [
      { dueOn: addDays(today, -20), paidOn: addDays(today, -21) },
      { dueOn: addDays(today, -12), paidOn: addDays(today, -12) },
      { dueOn: addDays(today, -5), paidOn: addDays(today, -3) },
    ],
    forecast: { firstNegative: null },
    goal: null,
  });
  return { today, ...index };
}

export async function getIndex(useApi: boolean): Promise<Result<RumoIndexView>> {
  if (!useApi) {
    // `?exemplo=novo` mostra quem acabou de começar, ainda sem nota. Só existe no mock.
    const novo = new URLSearchParams(window.location.search).get("exemplo") === "novo";
    return { ok: true, value: mockIndex(todayIso(), novo ? 5 : 60) };
  }
  return call<RumoIndexView>("GET", "/index");
}
