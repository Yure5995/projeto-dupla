// Cliente das preferências de lembrete (M6-05, `GET /v1/me/reminders` e `PATCH /v1/me/reminders/:kind`).
// Desde o M6-06, cada lembrete pode trazer `lastFailureAt` quando o último envio falhou.
// Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória.
import { call, type Result } from "../entries/client";
import { reminderCopy } from "./copy";

export type ReminderKind = "bill" | "goal_contribution";
export type ReminderChannel = "email";

export interface ReminderView {
  kind: ReminderKind;
  enabled: boolean;
  channel: ReminderChannel;
  /** Hora cheia em São Paulo, de 0 a 23. */
  hour: number;
  version: number;
  /** Quando o último envio falhou (ISO 8601). Só vem enquanto um envio não der certo de novo (M6-06). */
  lastFailureAt?: string;
}

export interface RemindersView {
  items: ReminderView[];
  /** Canais que já funcionam; a tela mostra só estes. */
  channels: ReminderChannel[];
}

/** Só o que mudou, mais a versão. */
export interface ReminderChanges {
  version: number;
  enabled?: boolean;
  channel?: ReminderChannel;
  hour?: number;
}

export interface RemindersClient {
  readonly mock: boolean;
  list(): Promise<Result<RemindersView>>;
  update(kind: ReminderKind, changes: ReminderChanges): Promise<Result<ReminderView>>;
}

export const httpRemindersClient: RemindersClient = {
  mock: false,
  list: () => call<RemindersView>("GET", "/me/reminders"),
  update: (kind, changes) => call<ReminderView>("PATCH", `/me/reminders/${kind}`, changes),
};

/** Mock em memória, com o mesmo padrão da API. Some ao recarregar a página. */
export function createMockRemindersClient(): RemindersClient {
  const items: ReminderView[] = [
    { kind: "bill", enabled: true, channel: "email", hour: 8, version: 1 },
    { kind: "goal_contribution", enabled: true, channel: "email", hour: 8, version: 1 },
  ];
  return {
    mock: true,
    async list() {
      return {
        ok: true,
        value: { items: items.map((item) => ({ ...item })), channels: ["email"] },
      };
    },
    async update(kind, { version, ...changes }) {
      const index = items.findIndex((item) => item.kind === kind);
      const current = items[index];
      if (!current || current.version !== version) {
        return { ok: false, message: reminderCopy.conflict };
      }
      const next = { ...current, ...changes, version: version + 1 };
      items[index] = next;
      return { ok: true, value: { ...next } };
    },
  };
}

export function remindersClient(): RemindersClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpRemindersClient : createMockRemindersClient();
}
