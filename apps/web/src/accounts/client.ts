// Cliente das contas de dinheiro (M2-17, `/v1/accounts`, do M2-03 e M2-06). Em produção é sempre a API;
// fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { call, type Result } from "../entries/client";

export const ACCOUNT_KINDS = ["checking", "savings", "cash", "digital_wallet"] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export interface AccountView {
  id: string;
  kind: AccountKind;
  name: string;
  /** Centavos, com sinal. */
  balance: number;
  archived: boolean;
  version: number;
}

export interface NewAccount {
  kind: AccountKind;
  name: string;
  openingBalance: number;
  openingDate: string;
}

export interface AccountList {
  items: AccountView[];
  /** Soma das contas não arquivadas, feita pela API. */
  total: number;
}

export interface AccountsClient {
  readonly mock: boolean;
  list(includeArchived: boolean): Promise<Result<AccountList>>;
  create(input: NewAccount): Promise<Result<AccountView>>;
  setArchived(account: AccountView, archived: boolean): Promise<Result<AccountView>>;
  /** Renomeia a conta; a API recusa nome repetido entre as contas ativas. */
  rename(account: AccountView, name: string): Promise<Result<AccountView>>;
  /** Informa o saldo que o banco mostra hoje; a API grava a diferença. */
  adjust(account: AccountView, balance: number): Promise<Result<unknown>>;
}

export const httpAccountsClient: AccountsClient = {
  mock: false,
  list: (includeArchived) =>
    call<AccountList>("GET", `/accounts${includeArchived ? "?includeArchived=true" : ""}`),
  create: (input) => call<AccountView>("POST", "/accounts", input),
  setArchived: (account, archived) =>
    call<AccountView>("PATCH", `/accounts/${account.id}`, { version: account.version, archived }),
  rename: (account, name) =>
    call<AccountView>("PATCH", `/accounts/${account.id}`, { version: account.version, name }),
  // Repetir o mesmo ajuste não soma duas vezes: a API compara com o saldo e recusa diferença zero.
  adjust: (account, balance) =>
    call<unknown>("POST", `/accounts/${account.id}/adjustments`, { balance }),
};

// As mesmas frases da API (`accounts.texts.ts` e `entries.texts.ts`).
const mockTexts = {
  notFound: "Não encontramos essa conta.",
  nameTaken: "Você já tem uma conta com esse nome.",
  nothingToAdjust: "O saldo já está igual ao que você informou. Não há o que ajustar.",
};

/** Mock em memória. Some ao recarregar a página. */
export function createMockAccountsClient(): AccountsClient {
  let next = 3;
  let accounts: AccountView[] = [
    {
      id: "conta-1",
      kind: "checking",
      name: "Conta corrente",
      balance: 210_000,
      archived: false,
      version: 1,
    },
    {
      id: "conta-2",
      kind: "digital_wallet",
      name: "Carteira digital",
      balance: 35_000,
      archived: false,
      version: 1,
    },
  ];
  const nameTaken = (name: string, except?: string) =>
    accounts.some(
      (a) => !a.archived && a.id !== except && a.name.toLowerCase() === name.toLowerCase(),
    );
  const replace = (account: AccountView) => {
    accounts = accounts.map((a) => (a.id === account.id ? account : a));
    return account;
  };
  return {
    mock: true,
    async list(includeArchived) {
      const active = accounts.filter((a) => !a.archived);
      return {
        ok: true,
        value: {
          items: includeArchived ? accounts : active,
          total: active.reduce((sum, a) => sum + a.balance, 0),
        },
      };
    },
    async create({ kind, name, openingBalance }) {
      if (nameTaken(name)) return { ok: false, message: mockTexts.nameTaken };
      const account: AccountView = {
        id: `conta-${next++}`,
        kind,
        name,
        balance: openingBalance,
        archived: false,
        version: 1,
      };
      accounts = [...accounts, account];
      return { ok: true, value: account };
    },
    async setArchived({ id }, archived) {
      const current = accounts.find((a) => a.id === id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (!archived && nameTaken(current.name, id))
        return { ok: false, message: mockTexts.nameTaken };
      return { ok: true, value: replace({ ...current, archived, version: current.version + 1 }) };
    },
    async rename({ id }, name) {
      const current = accounts.find((a) => a.id === id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (nameTaken(name, id)) return { ok: false, message: mockTexts.nameTaken };
      return { ok: true, value: replace({ ...current, name, version: current.version + 1 }) };
    },
    async adjust({ id }, balance) {
      const current = accounts.find((a) => a.id === id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (current.balance === balance) return { ok: false, message: mockTexts.nothingToAdjust };
      replace({ ...current, balance });
      return { ok: true, value: null };
    },
  };
}

let browserMock: AccountsClient | undefined;

export function accountsClient(): AccountsClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return httpAccountsClient;
  if (typeof window === "undefined") return createMockAccountsClient();
  // Um só por página aberta, para a conta criada em /contas aparecer também no Controle.
  return (browserMock ??= createMockAccountsClient());
}
