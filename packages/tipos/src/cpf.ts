import { z } from "zod";

// CPF do cadastro (M2-24). Circula só com os 11 números; na tela aparece mascarado.

const digit = (numbers: string) => {
  const sum = [...numbers].reduce((total, n, i) => total + Number(n) * (numbers.length + 1 - i), 0);
  const rest = (sum * 10) % 11;
  return rest === 10 ? "0" : String(rest);
};

/** Os dois dígitos verificadores dos 9 primeiros números. */
export function cpfCheckDigits(base: string): string {
  const first = digit(base);
  return first + digit(base + first);
}

/** 11 números com os dígitos certos. Repetidos (111.111.111-11) passam na conta, mas não existem. */
export function isValidCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  return cpf.endsWith(cpfCheckDigits(cpf.slice(0, 9)));
}

/** Aceita com ou sem pontos, traço e espaços; devolve só os 11 números. */
export const Cpf = z
  .string()
  .max(32)
  .transform((text) => text.replace(/[.\s-]/g, ""))
  .refine(isValidCpf, "Confira os números do CPF");

/** Como o CPF aparece na tela: `***.982.247-**`. */
export const maskCpf = (cpf: string) => `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
