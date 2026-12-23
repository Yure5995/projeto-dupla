import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { CASH_ACCOUNT_KINDS } from "../accounts/accounts.schemas";

/**
 * Investimentos e bens (RF-PAT-02) são contas dos tipos `investment` e `asset`, que já existem no banco
 * desde o M2-01. O valor é o saldo da conta: o primeiro vira um lançamento `opening` e cada atualização
 * vira um ajuste (`POST /v1/accounts/:id/adjustments`, RF-CTA-04), com o valor de antes e o de depois.
 */
export const NET_WORTH_ITEM_KINDS = ["investment", "asset"] as const;
export type NetWorthItemKind = (typeof NET_WORTH_ITEM_KINDS)[number];

/**
 * O que conta como reserva (RF-IDE-78): o dinheiro das contas e os investimentos. Bens e cartões ficam
 * de fora. Para mudar a regra, basta mudar esta lista.
 */
export const RESERVE_ACCOUNT_KINDS = [...CASH_ACCOUNT_KINDS, "investment"] as const;

/** Centavos, sem sinal: um bem ou investimento não começa negativo. Limite: R$ 9.999.999.999,99. */
const Value = z.int().min(0).max(999_999_999_999);
const Name = z.string().trim().min(1, "Dê um nome para o investimento ou bem").max(80);

export const CreateNetWorthItemBody = z.strictObject({
  kind: z.enum(NET_WORTH_ITEM_KINDS),
  name: Name,
  value: Value,
  /** Dia em que o item valia `value`. Sem data, vale hoje em São Paulo. */
  valueDate: z.iso.date().optional(),
});

/** Renomear, arquivar ou desarquivar. Para mudar o valor, use o ajuste da conta. */
export const UpdateNetWorthItemBody = z.strictObject({
  version: z.int().min(1),
  name: Name.optional(),
  archived: z.boolean().optional(),
});

export const NetWorthItemIdParam = z.strictObject({ id: z.uuid() });

export class CreateNetWorthItemDto extends createZodDto(CreateNetWorthItemBody) {}
export class UpdateNetWorthItemDto extends createZodDto(UpdateNetWorthItemBody) {}
export class NetWorthItemIdDto extends createZodDto(NetWorthItemIdParam) {}

export interface NetWorthItemView {
  id: string;
  kind: NetWorthItemKind;
  name: string;
  /** Valor em centavos: a soma dos movimentos pagos fora da lixeira, como o saldo de uma conta. */
  value: number;
  archived: boolean;
  version: number;
}

/** Uma linha do que a pessoa deve. */
export interface OwedLine {
  id: string;
  name: string | null;
  /** Centavos, positivo. */
  amount: number;
  /** `true` quando a dívida não tem saldo devedor informado e o valor é parcela × parcelas restantes. */
  estimated: boolean;
}

/** `GET /v1/net-worth` (RF-PAT-01): o que tem menos o que deve, numa resposta só. Tudo em centavos. */
export interface NetWorthView {
  /** O que tem − o que deve. Pode ser negativo. */
  netWorth: number;
  have: {
    total: number;
    /** Contas de dinheiro com saldo positivo (corrente, poupança, dinheiro vivo, carteira digital). */
    accounts: number;
    investments: number;
    assets: number;
  };
  owe: {
    total: number;
    /** O que está em aberto nos cartões, parcelas futuras incluídas (o "usado" do M2-10). */
    cards: number;
    /** Dívidas do diagnóstico (M2-14, M3-12). */
    debts: number;
    /** Contas com saldo negativo (ex.: cheque especial já usado). */
    negativeAccounts: number;
  };
  investments: NetWorthItemView[];
  assets: NetWorthItemView[];
  cards: OwedLine[];
  debts: (OwedLine & { kind: string })[];
  /** `true` quando pelo menos uma dívida entrou pela estimativa (sem saldo devedor informado). */
  hasEstimates: boolean;
}

/** `GET /v1/net-worth/runway` (RF-IDE-78): quanto tempo a reserva aguenta sem renda. Em centavos. */
export interface RunwayView {
  /** Soma dos saldos que contam como reserva, já sem o que está no negativo. Nunca menor que zero. */
  reserve: number;
  /** De onde vem a reserva. Pode ser negativo quando a conta está no negativo. */
  accounts: number;
  investments: number;
  /** Gasto médio de um mês. Zero quando ainda não há gasto. */
  monthlyExpense: number;
  /** Meses usados na média (AAAA-MM). Vazio: só entraram as contas recorrentes. */
  months: string[];
  /** Meses inteiros e dias cobertos. `null` quando ainda não há gasto para medir. */
  covers: { months: number; days: number } | null;
}
