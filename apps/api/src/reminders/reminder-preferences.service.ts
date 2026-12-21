import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { ReminderErrors } from "./reminders.errors";
import {
  DEFAULT_REMINDER,
  REMINDER_CHANNELS,
  REMINDER_KINDS,
} from "./reminder-preferences.schemas";
import type {
  ReminderKind,
  ReminderSettings,
  ReminderView,
  RemindersView,
  UpdateReminderDto,
} from "./reminder-preferences.schemas";

const select = { kind: true, enabled: true, channel: true, hour: true, version: true } as const;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Hora cheia agora em São Paulo (0 a 23). */
export function hourInSaoPaulo(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

/** O lembrete está ligado e já passou do horário escolhido hoje (São Paulo). */
export function isReminderDue(settings: ReminderSettings, now: Date): boolean {
  return settings.enabled && hourInSaoPaulo(now) >= settings.hour;
}

/**
 * Preferências de lembrete (M6-05, RF-LEM-03): ligado ou desligado, canal e horário de cada lembrete.
 * São da pessoa, não do espaço. O id vem sempre da sessão, nunca do pedido. Sem linha salva, vale o
 * `DEFAULT_REMINDER`; a linha só nasce quando a pessoa salva.
 *
 * Os lembretes (conta a vencer do M3-14, aporte do M6-06) leem daqui com `settingsFor`.
 */
@Injectable()
export class ReminderPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<RemindersView> {
    const rows = await this.prisma.reminderPreference.findMany({ where: { userId }, select });
    const saved = new Map(rows.map((row) => [row.kind, row]));
    return {
      items: REMINDER_KINDS.map(
        (kind) => saved.get(kind) ?? { kind, ...DEFAULT_REMINDER, version: 1 },
      ),
      channels: [...REMINDER_CHANNELS],
    };
  }

  async update(
    userId: string,
    kind: ReminderKind,
    input: UpdateReminderDto,
  ): Promise<ReminderView> {
    const { version, ...changes } = input;
    // Só grava se ninguém mudou desde que a pessoa abriu a tela (RNF-DAD-09).
    const { count } = await this.prisma.reminderPreference.updateMany({
      where: { userId, kind, version },
      data: { ...changes, version: { increment: 1 } },
    });
    if (count === 0) await this.createFromDefault(userId, kind, version, changes);
    const row = await this.prisma.reminderPreference.findUnique({
      where: { userId_kind: { userId, kind } },
      select,
    });
    if (!row) throw ReminderErrors.versionConflict();
    return row;
  }

  /**
   * Preferência de cada pessoa para um lembrete, com o padrão para quem nunca salvou. Quem não está no
   * mapa devolvido não existe mais; quem chama trata como desligado.
   */
  async settingsFor(kind: ReminderKind, userIds: string[]): Promise<Map<string, ReminderSettings>> {
    const rows = await this.prisma.reminderPreference.findMany({
      where: { kind, userId: { in: userIds } },
      select: { userId: true, enabled: true, channel: true, hour: true },
    });
    const result = new Map<string, ReminderSettings>(
      userIds.map((id) => [id, { ...DEFAULT_REMINDER }]),
    );
    for (const { userId, ...settings } of rows) result.set(userId, settings);
    return result;
  }

  /** Primeira vez que a pessoa salva este lembrete: a versão do padrão é 1, e a linha nasce com 2. */
  private async createFromDefault(
    userId: string,
    kind: ReminderKind,
    version: number,
    changes: Partial<ReminderSettings>,
  ): Promise<void> {
    if (version !== 1) throw ReminderErrors.versionConflict();
    try {
      await this.prisma.reminderPreference.create({
        data: { userId, kind, ...DEFAULT_REMINDER, ...changes, version: 2 },
      });
    } catch (error) {
      // Outro aparelho salvou primeiro (ou a linha já existia com outra versão).
      if (isUniqueViolation(error)) throw ReminderErrors.versionConflict();
      throw error;
    }
  }
}
