import { randomInt } from "node:crypto";

import { cpfCheckDigits } from "@rumo/tipos";

/** CPF fictício, sorteado na hora: cada CPF abre uma conta só (M2-24). */
export function freshCpf(): string {
  const base = String(randomInt(100_000_000, 999_999_999));
  return base + cpfCheckDigits(base);
}
