import { Injectable } from "@nestjs/common";

import { CPF_CONTEXT, EMAIL_CONTEXT } from "../auth/auth.constants";
import {
  aiMessageContext,
  notesContext,
  partnerLeadContext,
} from "../common/crypto/encrypted-fields";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { textCell } from "../entries/entries-export";
import type { Prisma } from "../generated/prisma/client";

export type ExportedRow = Record<string, unknown>;
export type ExportedTables = Partial<Record<Prisma.ModelName, ExportedRow[]>>;

export interface AccountExport {
  format: "rumo-export/1";
  exportedAt: string;
  /** Como ler: valores em centavos, datas em ISO 8601 (UTC) e dia civil como AAAA-MM-DD. */
  notes: string;
  tables: ExportedTables;
}

/** Tira hash, texto cifrado e outros bytes: a cópia leva o dado aberto, nunca o técnico. */
function plain(row: object): ExportedRow {
  const out: ExportedRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Uint8Array || /(Hash|Ciphertext)$/.test(key)) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Cópia de todos os dados da pessoa (RNF-SEG-36, portabilidade), tabela por tabela, guiada pelo
 * `DATA_REGISTRY`. As consultas rodam uma de cada vez, de propósito (o banco de teste tem uma conexão).
 */
@Injectable()
export class AccountExporter {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {}

  async build(userId: string, now = new Date()): Promise<AccountExport> {
    const db = this.prisma;
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    const memberships = await db.spaceMember.findMany({ where: { userId } });
    const spaceIds = memberships.map((m) => m.spaceId);
    const inSpace = { spaceId: { in: spaceIds } };
    const viaEntry = { entry: inSpace };

    const tables: ExportedTables = {};
    tables.User = [
      {
        ...plain(user),
        email: this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
        cpf: user.cpfCiphertext ? this.cipher.decrypt(user.cpfCiphertext, CPF_CONTEXT) : null,
      },
    ];
    tables.Consent = (await db.consent.findMany({ where: { userId } })).map(plain);
    tables.Session = (await db.session.findMany({ where: { userId } })).map(plain);
    tables.EmailChange = (await db.emailChange.findMany({ where: { userId } })).map((c) => ({
      ...plain(c),
      newEmail: this.cipher.decrypt(c.newEmailCiphertext, EMAIL_CONTEXT),
    }));
    tables.LessonCompletion = (await db.lessonCompletion.findMany({ where: { userId } })).map(
      plain,
    );
    tables.SecurityEvent = (await db.securityEvent.findMany({ where: { userId } })).map(plain);
    tables.SpaceMember = memberships.map(plain);

    tables.Space = (await db.space.findMany({ where: { id: { in: spaceIds } } })).map(plain);
    tables.Account = (await db.account.findMany({ where: inSpace })).map(plain);
    tables.CardSettings = (await db.cardSettings.findMany({ where: { account: inSpace } })).map(
      plain,
    );
    tables.Invoice = (await db.invoice.findMany({ where: { card: inSpace } })).map(plain);
    tables.Category = (await db.category.findMany({ where: inSpace })).map(plain);
    tables.Entry = (await db.entry.findMany({ where: inSpace })).map((e) => ({
      ...plain(e),
      notes: e.notesCiphertext
        ? this.cipher.decrypt(e.notesCiphertext, notesContext(e.spaceId))
        : null,
    }));
    tables.Movement = (await db.movement.findMany({ where: viaEntry })).map(plain);
    tables.EntryCategory = (await db.entryCategory.findMany({ where: viaEntry })).map(plain);
    tables.Tag = (await db.tag.findMany({ where: inSpace })).map(plain);
    tables.EntryTag = (await db.entryTag.findMany({ where: viaEntry })).map(plain);
    tables.Store = (await db.store.findMany({ where: inSpace })).map(plain);
    tables.EntryItem = (await db.entryItem.findMany({ where: viaEntry })).map(plain);
    tables.InstallmentPurchase = (await db.installmentPurchase.findMany({ where: inSpace })).map(
      plain,
    );
    tables.Recurrence = (await db.recurrence.findMany({ where: inSpace })).map(plain);
    tables.Budget = (await db.budget.findMany({ where: inSpace })).map(plain);
    tables.BudgetLimit = (await db.budgetLimit.findMany({ where: { budget: inSpace } })).map(plain);
    tables.Debt = (await db.debt.findMany({ where: inSpace })).map(plain);
    tables.Goal = (await db.goal.findMany({ where: inSpace })).map(plain);
    tables.GoalContribution = (
      await db.goalContribution.findMany({ where: { goal: inSpace } })
    ).map(plain);
    tables.AuditLog = (await db.auditLog.findMany({ where: inSpace })).map(plain);
    tables.StatementImport = (await db.statementImport.findMany({ where: inSpace })).map(plain);
    tables.ImportedItem = (await db.importedItem.findMany({ where: { import: inSpace } })).map(
      plain,
    );
    tables.CategoryRule = (await db.categoryRule.findMany({ where: inSpace })).map(plain);
    tables.SubscriptionDismissal = (
      await db.subscriptionDismissal.findMany({ where: inSpace })
    ).map(plain);
    tables.Plan = (await db.plan.findMany({ where: { goal: inSpace } })).map(plain);
    tables.BillReminder = (await db.billReminder.findMany({ where: { userId } })).map(plain);
    tables.GoalReminder = (await db.goalReminder.findMany({ where: { userId } })).map(plain);
    tables.ReminderPreference = (await db.reminderPreference.findMany({ where: { userId } })).map(
      plain,
    );
    tables.ReminderFailure = (await db.reminderFailure.findMany({ where: { userId } })).map(plain);
    tables.PartnerConsent = (await db.partnerConsent.findMany({ where: { userId } })).map(plain);
    tables.PartnerLead = (
      await db.partnerLead.findMany({
        where: { userId },
        include: { partner: { select: { name: true } } },
      })
    ).map(({ partner, ...lead }) => {
      // Só o que foi enviado sobre a pessoa; o e-mail de contato do parceiro fica de fora, como na tela.
      const sent = JSON.parse(
        this.cipher.decrypt(lead.payloadCiphertext, partnerLeadContext(userId)),
      ) as { data: unknown };
      return { ...plain(lead), partnerName: partner.name, sentData: sent.data };
    });
    tables.AiUserSpendDay = (await db.aiUserSpendDay.findMany({ where: { userId } })).map(plain);
    tables.AiConversation = (await db.aiConversation.findMany({ where: { userId } })).map(plain);
    tables.AiMessage = (
      await db.aiMessage.findMany({
        where: { userId },
        orderBy: [{ conversationId: "asc" }, { position: "asc" }],
      })
    ).map((m) => ({
      ...plain(m),
      content: this.cipher.decrypt(m.contentCiphertext, aiMessageContext(userId)),
    }));
    tables.AiMessageDay = (await db.aiMessageDay.findMany({ where: { userId } })).map(plain);
    tables.PremiumInterest = (await db.premiumInterest.findMany({ where: { userId } })).map(plain);
    tables.ActivityMark = (await db.activityMark.findMany({ where: { userId } })).map(plain);
    tables.MonthClosing = (await db.monthClosing.findMany({ where: inSpace })).map(plain);

    return {
      format: "rumo-export/1",
      exportedAt: now.toISOString(),
      notes:
        "Valores em centavos. Datas e horas em ISO 8601 (UTC); dia sem hora como AAAA-MM-DD. " +
        "Cada tabela é uma lista de registros.",
      tables,
    };
  }
}

const jsonValue = (_key: string, value: unknown) =>
  typeof value === "bigint" ? value.toString() : value;

export function exportJson(data: AccountExport): string {
  return JSON.stringify(data, jsonValue, 2);
}

/**
 * CSV num arquivo só, uma linha por campo: Tabela;Registro;Campo;Valor. Abre em qualquer planilha
 * sem precisar de zip. Toda célula passa pela proteção contra fórmula (RNF-SEG-24).
 */
export function exportCsv(data: AccountExport): string {
  const lines = ["Tabela;Registro;Campo;Valor"];
  for (const [table, rows] of Object.entries(data.tables)) {
    rows?.forEach((row, index) => {
      const id = typeof row.id === "string" ? row.id : String(index + 1);
      for (const [field, value] of Object.entries(row)) {
        const text =
          value === null || value === undefined
            ? null
            : value instanceof Date
              ? value.toISOString()
              : typeof value === "object"
                ? JSON.stringify(value, jsonValue)
                : String(value);
        lines.push([table, textCell(id), field, textCell(text)].join(";"));
      }
    });
  }
  return String.fromCharCode(0xfeff) + lines.join("\r\n") + "\r\n";
}
