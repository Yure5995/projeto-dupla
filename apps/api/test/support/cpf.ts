import { randomInt } from "node:crypto";

import { cpfCheckDigits, isValidCpf } from "@rumo/tipos";

/** CPF fictício, sorteado na hora, com os dígitos certos. Cada conta de teste precisa de um só dela. */
export function freshCpf(): string {
  const base = randomInt(0, 1_000_000_000).toString().padStart(9, "0");
  const cpf = base + cpfCheckDigits(base);
  return isValidCpf(cpf) ? cpf : freshCpf();
}
