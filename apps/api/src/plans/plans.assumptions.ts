import type { BasisPoints } from "@rumo/tipos";

// Premissas fixas do comparador (RF-CMP-06). Aparecem na resposta, e a pessoa pode trocar o
// rendimento na chamada (RF-CMP-07). Proposta do Yure em 18/12/2026, ver `docs/DECISOES.md`.

/**
 * Rendimento ao mês usado em "juntar e comprar à vista", já sem imposto: 0,50%, perto da poupança.
 * É premissa, não promessa (REQUISITOS, seção 2): fica baixo para não vender um caminho que não acontece.
 */
export const DEFAULT_SAVINGS_MONTHLY_RATE = 50 as BasisPoints;

/** Maior rendimento ao mês que a pessoa pode pôr na simulação: 3%. */
export const MAX_SAVINGS_MONTHLY_RATE = 300;
