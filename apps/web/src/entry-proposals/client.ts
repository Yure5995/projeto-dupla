import { assistantRequest, type Reply } from "../assistant/client";
import { entriesClient, type EntryView } from "../entries/client";

/** O gasto que a IA propôs (M5-07). Ainda não existe: só vira lançamento quando a pessoa confirma. */
export interface EntryProposal {
  /** Centavos. */
  amount: number;
  date: string;
  /** `null` quando não deu para saber: a pessoa escolhe. */
  accountId: string | null;
  categoryId: string | null;
}

export interface ConfirmedEntry {
  amount: number;
  date: string;
  accountId: string;
  categoryId?: string;
}

/** A mesma `key` nunca grava duas vezes, nem com clique duplo nem tentando de novo depois de uma falha. */
export async function confirmProposal(
  entry: ConfirmedEntry,
  key: string,
  today: string,
): Promise<Reply<EntryView>> {
  const entries = entriesClient(today);
  if (!entries.mock) {
    return assistantRequest<EntryView>("POST", "/entry-proposals/confirm", entry, {
      "Idempotency-Key": key,
    });
  }
  const result = await entries.create({ kind: "expense", paid: true, ...entry });
  return result.ok ? result : { ...result, code: "mock" };
}
