// Limites das rotas caras ou sensíveis (RNF-SEG-42, M7-14), por pessoa ou IP, a cada minuto. A rota usa
// `@Throttle({ default: ROUTE_LIMITS.<tipo> })`; o teste `throttle-limits.test.ts` confere que cada rota
// cara está no limite dela ou abaixo. O resto da API fica no padrão de `app.module.ts`.

const MINUTE = 60_000;

export const DEFAULT_LIMIT = { limit: 120, ttl: MINUTE } as const;

export const ROUTE_LIMITS = {
  /** Pedir o código de login ou de troca de e-mail: cada pedido manda um e-mail (custa e pode virar spam). */
  sendCode: { limit: 5, ttl: MINUTE },
  /** Conferir o código: segura quem tenta adivinhar. */
  verifyCode: { limit: 10, ttl: MINUTE },
  /** Renovar a sessão. */
  refresh: { limit: 30, ttl: MINUTE },
  /** Mandar mensagem ao assistente (M5-04, M5-07): cada uma custa. O teto de gasto do dia vem antes. */
  ai: { limit: 10, ttl: MINUTE },
  /** Mandar extrato ou comprovante (M3-15, M3-21). */
  upload: { limit: 20, ttl: MINUTE },
  /** Exportar lançamentos ou a conta inteira (RF-LAN-12, M7-11): lê muito do banco. */
  export: { limit: 10, ttl: MINUTE },
} as const;
