import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";

export type UsageEventValue = string | number | boolean | null;

const NAME = /^[a-z][a-z0-9_]{2,63}$/;
const KEY = /^[a-z][a-zA-Z0-9_]{0,39}$/;
const MAX_KEYS = 20;
const MAX_STRING = 64;
// Chaves que indicam dado pessoal: o evento é recusado.
const PERSONAL_KEY =
  /(email|e_mail|phone|telefone|name|nome|cpf|document|address|endereco|ip|token|password|senha|user_?id)/i;
const LOOKS_LIKE_EMAIL = /[^\s@]+@[^\s@]+/;
const LOOKS_LIKE_DOCUMENT = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/;

/**
 * Eventos de uso para as métricas das hipóteses (RNF-OPE-05).
 * Sem dados pessoais e sem quem fez: o evento conta "o quê", nunca "quem".
 */
@Injectable()
export class UsageEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async track(name: string, properties: Record<string, UsageEventValue> = {}): Promise<void> {
    assertSafeEvent(name, properties);
    await this.prisma.usageEvent.create({ data: { name, properties } });
  }
}

export function assertSafeEvent(name: string, properties: Record<string, UsageEventValue>): void {
  if (!NAME.test(name)) throw new Error(`Nome de evento inválido: ${name}`);
  const entries = Object.entries(properties);
  if (entries.length > MAX_KEYS) throw new Error("Evento com propriedades demais.");
  for (const [key, value] of entries) {
    if (!KEY.test(key) || PERSONAL_KEY.test(key))
      throw new Error(`Propriedade não permitida: ${key}`);
    if (typeof value === "string") {
      if (
        value.length > MAX_STRING ||
        LOOKS_LIKE_EMAIL.test(value) ||
        LOOKS_LIKE_DOCUMENT.test(value)
      ) {
        throw new Error(`Valor não permitido em ${key}.`);
      }
    } else if (value !== null && typeof value !== "number" && typeof value !== "boolean") {
      throw new Error(`Valor não permitido em ${key}.`);
    }
  }
}
