import { call } from "../entries/client";

// Renda média da pessoa, para preencher o preço em horas (RF-IDE-60). Como nos outros clientes, em
// produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um valor inventado.

const mockIncome = 520_000;

/** Renda média por mês, em centavos, ou `null` se não há (sem renda, sem sessão ou sem internet). */
export async function monthlyIncome(): Promise<number | null> {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_AUTH_API !== "1") {
    return mockIncome;
  }
  const result = await call<{ monthlyIncome: number }>("GET", "/plan/income");
  return result.ok && result.value.monthlyIncome > 0 ? result.value.monthlyIncome : null;
}
