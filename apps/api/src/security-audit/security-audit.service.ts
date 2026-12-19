import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import type { Prisma } from "../generated/prisma/client";

/** Os valores do enum `security_event_kind`. Área nova acrescenta no fim, com uma migração. */
export type SecurityEventKind =
  | "login_succeeded"
  | "login_failed"
  | "contact_change_requested"
  | "contact_change_confirmed"
  | "contact_change_cancelled"
  | "contact_change_completed"
  | "data_exported"
  | "account_deleted"
  | "consent_given"
  | "consent_revoked"
  | "partner_shared"
  | "admin_access"
  | "admin_lead_status_changed"
  | "admin_partner_changed";

export type SecurityEventDetail = string | number | boolean | null | string[];

export interface SecurityEventInput {
  kind: SecurityEventKind;
  /** De quem é a conta ou o dado. Nulo quando não se sabe. */
  userId?: string | null;
  /** Quem fez, quando não é a própria pessoa (o admin do M7-02). */
  actorUserId?: string | null;
  details?: Record<string, SecurityEventDetail>;
}

type Db = Pick<Prisma.TransactionClient, "securityEvent">;

const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;
const MAX_KEYS = 10;
const MAX_STRING = 64;
// Chaves e valores que indicam dado pessoal: o registro é recusado (o log fica 6 meses ou mais).
const PERSONAL_KEY =
  /(email|e_mail|phone|telefone|name|nome|cpf|document|address|endereco|token|password|senha|code|codigo)/i;
const IP_KEY = /^ip$|^ip[A-Z]|Ip$|Ip[A-Z]/;
const LOOKS_LIKE_EMAIL = /[^\s@]+@[^\s@]+/;
const LOOKS_LIKE_DOCUMENT = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/;
// Código de linha (UUID) não é documento, mesmo quando tem 11 números seguidos por acaso.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Log de auditoria de segurança (M7-03, RNF-SEG-10 e RNF-SEG-38): um serviço só que cada área chama.
 * Grava login, falha, troca de contato, exportação, exclusão, consentimento, envio a parceiro e
 * acesso de admin (quem viu o quê). A tabela é só de acréscimo e guarda cada linha por no mínimo
 * 6 meses; o próprio banco garante isso. Nada de e-mail, telefone, IP, código ou valor: só ids e o
 * tipo do evento, para o log não virar outra cópia dos dados da pessoa.
 */
@Injectable()
export class SecurityAuditService {
  private readonly logger = new Logger(SecurityAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Grava o evento. Passe `tx` para gravar junto com a mudança que ele registra: se a transação
   * desfaz, o registro some junto, e se o registro falha, a mudança também não acontece.
   */
  async record(input: SecurityEventInput, tx?: Db): Promise<void> {
    const details = input.details ?? {};
    assertSafeDetails(details);
    await (tx ?? this.prisma).securityEvent.create({
      data: {
        kind: input.kind,
        userId: input.userId ?? null,
        actorUserId: input.actorUserId ?? null,
        details,
      },
    });
  }

  /**
   * Para eventos que acompanham um erro (como a falha de login): o erro da pessoa é o que importa,
   * então um problema ao gravar fica no log da aplicação e não troca o erro que ela recebe.
   */
  async recordQuietly(input: SecurityEventInput): Promise<void> {
    try {
      await this.record(input);
    } catch (error) {
      this.logger.error({ err: error, kind: input.kind }, "Evento de auditoria não gravado.");
    }
  }
}

export function assertSafeDetails(details: Record<string, SecurityEventDetail>): void {
  const entries = Object.entries(details);
  if (entries.length > MAX_KEYS) throw new Error("Evento de auditoria com detalhes demais.");
  const safeString = (value: string) =>
    value.length <= MAX_STRING &&
    !LOOKS_LIKE_EMAIL.test(value) &&
    (UUID.test(value) || !LOOKS_LIKE_DOCUMENT.test(value));
  for (const [key, value] of entries) {
    if (!KEY.test(key) || PERSONAL_KEY.test(key) || IP_KEY.test(key))
      throw new Error(`Detalhe não permitido na auditoria: ${key}`);
    const ok =
      value === null ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      (typeof value === "string" && safeString(value)) ||
      (Array.isArray(value) && value.length <= MAX_KEYS && value.every(safeString));
    if (!ok) throw new Error(`Valor não permitido na auditoria em ${key}.`);
  }
}
