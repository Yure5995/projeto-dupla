import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";

import type { AccountView } from "../../accounts/accounts.schemas";
import { AccountsService } from "../../accounts/accounts.service";
import { CategoriesService } from "../../categories/categories.service";
import type { CategoryView } from "../../categories/categories.schemas";
import { normalizeDescription } from "../../category-rules/category-rules.schemas";
import { addDaysCivil, todayInSaoPaulo } from "../../common/civil-date";
import { type AiTool, AiToolbox, type AiToolError } from "../tools/ai-toolbox";
import { AI_TOOLS_TEXTS } from "../tools/ai-tools.texts";
import { money, type Money } from "../tools/read-tools";
import type { EntryProposal } from "./entry-proposals.schemas";
import { ENTRY_PROPOSAL_TEXTS as T } from "./entry-proposals.texts";

/** Nome da ferramenta, como aparece em `sources` da resposta. */
export const PROPOSE_ENTRY = "propor_lancamento";

const Args = z
  .strictObject({
    // Reais e centavos separados: a IA copia o que a pessoa disse, sem converter nem fazer conta.
    reais: z.int().min(0).max(9_999_999_999).describe(T.reaisArg),
    centavos: z.int().min(0).max(99).optional().describe(T.centavosArg),
    daysAgo: z.int().min(0).max(366).optional().describe(T.daysAgoArg),
    date: z.iso.date().optional().describe(T.dateArg),
    account: z.string().trim().min(1).max(80).optional().describe(T.accountArg),
    category: z.string().trim().min(1).max(60).optional().describe(T.categoryArg),
  })
  .refine((args) => args.reais * 100 + (args.centavos ?? 0) > 0, { path: ["reais"] })
  .refine((args) => args.daysAgo === undefined || args.date === undefined, { path: ["date"] });
type Args = z.infer<typeof Args>;

/** A categoria dita não existe: a IA escolhe uma da lista e chama de novo. */
interface UnknownCategory {
  error: "unknown_category";
  message: string;
  categories: string[];
}

/** O que volta para a IA quando a proposta deu certo. */
interface ProposedEntry {
  saved: false;
  amount: Money;
  date: string;
  account: { id: string; kind: string; kindLabel: string } | null;
  category: { id: string; name: string } | null;
  message: string;
}

/**
 * Ferramenta "propor lançamento" (M5-07, RF-IA-02, RNF-SEG-28): só monta a proposta, sem gravar nada. Quem
 * grava é a rota de confirmar, com os campos que a pessoa conferiu. A IA nunca vê o nome que a pessoa deu à
 * conta (D-18): ela repete as palavras da pessoa e a API acha a conta.
 */
@Injectable()
export class ProposeEntryTool implements OnModuleInit {
  constructor(
    private readonly toolbox: AiToolbox,
    private readonly accounts: AccountsService,
    private readonly categories: CategoriesService,
  ) {}

  onModuleInit(): void {
    const tool: AiTool<Args> = {
      name: PROPOSE_ENTRY,
      description: T.tool,
      args: Args,
      run: (userId, args) => this.propose(userId, args),
    };
    this.toolbox.register(tool as AiTool<never>);
  }

  async propose(
    userId: string,
    args: Args,
  ): Promise<ProposedEntry | AiToolError | UnknownCategory> {
    const today = todayInSaoPaulo();
    const date = args.date ?? addDaysCivil(today, -(args.daysAgo ?? 0));
    if (date > today) {
      return { error: "invalid_arguments", message: T.futureDate };
    }

    let category: { id: string; name: string } | null = null;
    if (args.category) {
      const options = expenseCategories(await this.categories.list(userId));
      category = match(args.category, options);
      if (!category) {
        return {
          error: "unknown_category",
          message: T.unknownCategory,
          categories: [...new Set(options.map((option) => option.name))],
        };
      }
    }

    const { items } = await this.accounts.list(userId, false);
    const account = findAccount(args.account, items);
    return {
      saved: false,
      amount: money(args.reais * 100 + (args.centavos ?? 0)),
      date,
      account: account && {
        id: account.id,
        kind: account.kind,
        kindLabel: AI_TOOLS_TEXTS.accountKinds[account.kind],
      },
      category: category && { id: category.id, name: category.name },
      message: account ? T.notSaved : T.chooseAccount,
    };
  }
}

/** O resultado da ferramenta como a tela recebe; `null` se a ferramenta devolveu erro. */
export function proposalFrom(result: unknown): EntryProposal | null {
  if (!result || typeof result !== "object" || !("saved" in result)) return null;
  const value = result as ProposedEntry;
  return {
    amount: value.amount.cents,
    date: value.date,
    accountId: value.account?.id ?? null,
    categoryId: value.category?.id ?? null,
  };
}

/** Categorias de gasto que dá para usar, principais e subcategorias, sem as ocultas. */
function expenseCategories(roots: CategoryView[]): { id: string; name: string }[] {
  return roots
    .filter((root) => root.kind === "expense" && !root.hidden)
    .flatMap((root) => [root, ...root.children.filter((child) => !child.hidden)]);
}

function findAccount(said: string | undefined, accounts: AccountView[]): AccountView | null {
  // Sem dizer a conta, só dá para saber quando há uma só.
  if (!said) return accounts.length === 1 ? accounts[0]! : null;
  const byName = match(said, accounts);
  if (byName) return byName;
  const kind = normalizeDescription(said);
  const sameKind = accounts.filter(
    (account) => normalizeDescription(AI_TOOLS_TEXTS.accountKinds[account.kind]) === kind,
  );
  return sameKind.length === 1 ? sameKind[0]! : null;
}

/**
 * Acha pelo nome, sem diferença de acento nem maiúscula: primeiro igual, depois um nome dentro do outro em
 * palavras inteiras ("nubank" em "Conta Nubank"). Mais de um possível: `null`, e a pessoa escolhe.
 */
function match<T extends { name: string }>(said: string, options: readonly T[]): T | null {
  const wanted = normalizeDescription(said);
  if (!wanted) return null;
  const named = options.map((option) => ({ option, name: normalizeDescription(option.name) }));
  const same = named.filter(({ name }) => name === wanted);
  if (same.length > 0) return same.length === 1 ? same[0]!.option : null;
  const close = named.filter(
    ({ name }) => name !== "" && (hasWords(name, wanted) || hasWords(wanted, name)),
  );
  return close.length === 1 ? close[0]!.option : null;
}

const hasWords = (text: string, words: string) => ` ${text} `.includes(` ${words} `);
