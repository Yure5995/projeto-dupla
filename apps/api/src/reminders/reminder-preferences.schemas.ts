import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { REMINDER_TEXTS as T } from "./reminders.texts";

/** Os lembretes da pessoa (RF-LEM-01 e 02), na ordem da tela: conta a vencer e aporte da meta. */
export const REMINDER_KINDS = ["bill", "goal_contribution"] as const;

/**
 * Canais que já funcionam. Começa só com e-mail; o WhatsApp entra aqui (e no enum do banco) quando o
 * M5-10 estiver pronto. A tela mostra só os canais desta lista.
 */
export const REMINDER_CHANNELS = ["email"] as const;

export type ReminderKind = (typeof REMINDER_KINDS)[number];
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export interface ReminderSettings {
  enabled: boolean;
  channel: ReminderChannel;
  /** Hora cheia em São Paulo (0 a 23): o lembrete sai na primeira rodada do agendador a partir dela. */
  hour: number;
}

/**
 * Vale enquanto a pessoa não salvou nada: ligado, por e-mail, a partir das 8h (o mesmo que o M3-14 já
 * fazia). Depois que a pessoa salva, vale a linha dela; desligado nunca volta a ligar sozinho.
 */
export const DEFAULT_REMINDER: ReminderSettings = { enabled: true, channel: "email", hour: 8 };

export const ReminderKindParam = z.strictObject({ kind: z.enum(REMINDER_KINDS) });

export class ReminderKindDto extends createZodDto(ReminderKindParam) {}

/** Só o que mudou, mais a versão. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateReminderBody = z
  .strictObject({
    version: z.int().min(1),
    enabled: z.boolean().optional(),
    channel: z.enum(REMINDER_CHANNELS).optional(),
    hour: z.int(T.invalidHour).min(0, T.invalidHour).max(23, T.invalidHour).optional(),
  })
  .refine(
    (body) => body.enabled !== undefined || body.channel !== undefined || body.hour !== undefined,
    T.nothingToChange,
  );

export class UpdateReminderDto extends createZodDto(UpdateReminderBody) {}

export interface ReminderView extends ReminderSettings {
  kind: ReminderKind;
  /** 1 enquanto a pessoa não salvou nada (vale o padrão). */
  version: number;
  /**
   * Quando o último envio deste lembrete falhou (ISO 8601), se falhou e ainda não deu certo depois
   * (M6-06). Sem falha pendente, o campo não vem.
   */
  lastFailureAt?: string;
}

export interface RemindersView {
  items: ReminderView[];
  channels: ReminderChannel[];
}
