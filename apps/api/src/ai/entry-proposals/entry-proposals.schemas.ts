import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { CreateEntryFields } from "../../entries/entries.schemas";

/**
 * O gasto que a IA propôs, para a tela abrir o cartão de confirmação (M5-08). Não existe no banco: vai só
 * na resposta da mensagem. Sem nomes: a tela já tem as contas e as categorias da pessoa.
 */
export interface EntryProposal {
  /** Centavos, sempre positivo. */
  amount: number;
  date: string;
  /** `null` quando não deu para saber qual conta: a pessoa escolhe. */
  accountId: string | null;
  categoryId: string | null;
}

/** Os campos que a pessoa conferiu no cartão, com as mesmas regras de `POST /v1/entries`. Sempre gasto pago. */
export const ConfirmProposalBody = CreateEntryFields.pick({
  amount: true,
  date: true,
  accountId: true,
  categoryId: true,
});

export class ConfirmProposalDto extends createZodDto(ConfirmProposalBody) {}
export type ConfirmProposal = z.infer<typeof ConfirmProposalBody>;
