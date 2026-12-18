// Cliente da importação de extrato (M3-16 e M3-17: `/v1/imports` e `/v1/category-rules`).
// Segue a mesma escolha dos lançamentos: em produção, ou com NEXT_PUBLIC_AUTH_API=1, usa a API de verdade;
// fora disso, um mock em memória que não lê o arquivo e mostra sempre o mesmo extrato de exemplo.

import { fetchWithSession } from "../auth/session-fetch";
import { call, type Result } from "../entries/client";
import { importsCopy } from "./copy";
import type { CsvColumns } from "./csv-preview";

export interface ImportLine {
  number: number;
  date: string;
  /** Centavos com sinal: negativo é gasto, positivo é entrada. */
  amount: number;
  description: string | null;
  /** Já entrou nesta conta por outra importação: não será criada de novo (RF-LAN-05). */
  duplicate: boolean;
  suggestion: { categoryId: string; source: "rule" | "history" } | null;
}

export interface ImportView {
  id: string;
  version: number;
  lines: ImportLine[];
  skipped: { position: number; message: string }[];
}

export interface ConfirmInput {
  version: number;
  exclude: number[];
  /** Só as linhas em que a pessoa mexeu; as outras entram com a categoria sugerida. */
  categories: { number: number; categoryId: string | null }[];
}

export interface ConfirmView {
  created: number;
  duplicates: number;
  excluded: number;
}

export interface ImportsClient {
  readonly mock: boolean;
  /** `columns` só para CSV; o OFX já diz o que é cada campo. */
  upload(accountId: string, file: File, columns: CsvColumns | null): Promise<Result<ImportView>>;
  get(id: string): Promise<Result<ImportView>>;
  confirm(id: string, input: ConfirmInput): Promise<Result<ConfirmView>>;
  createRule(pattern: string, categoryId: string): Promise<Result<unknown>>;
}

const httpImportsClient: ImportsClient = {
  mock: false,
  async upload(accountId, file, columns) {
    const form = new FormData();
    form.set("accountId", accountId);
    if (columns) {
      form.set("dateColumn", String(columns.dateColumn));
      form.set("amountColumn", String(columns.amountColumn));
      if (columns.descriptionColumn !== null)
        form.set("descriptionColumn", String(columns.descriptionColumn));
      form.set("hasHeader", String(columns.hasHeader));
      form.set("delimiter", columns.delimiter);
      form.set("dateFormat", columns.dateFormat);
      form.set("decimalSeparator", columns.decimalSeparator);
    }
    form.set("file", file);
    // Não usa o `call`, que só manda JSON. Sem Content-Type: o navegador põe o do formulário.
    // `fetchWithSession` renova a sessão vencida e repete o envio uma vez (o FormData pode ir de novo).
    const failed = { ok: false, message: importsCopy.unexpected } as const;
    try {
      const response = await fetchWithSession("/api/v1/imports", {
        method: "POST",
        credentials: "include",
        headers: { "X-Requested-With": "rumo" },
        body: form,
      });
      const data = (await response.json().catch(() => null)) as unknown;
      if (response.ok && data) return { ok: true, value: data as ImportView };
      const message = (data as { message?: unknown } | null)?.message;
      return typeof message === "string" ? { ok: false, message } : failed;
    } catch {
      return failed;
    }
  },
  get: (id) => call<ImportView>("GET", `/imports/${id}`),
  confirm: (id, input) => call<ConfirmView>("POST", `/imports/${id}/confirm`, input),
  createRule: (pattern, categoryId) =>
    call<unknown>("POST", "/category-rules", { pattern, categoryId }),
};

/** Extrato de exemplo. As categorias são as do mock dos lançamentos. */
export function createMockImportsClient(today: string): ImportsClient {
  const month = today.slice(0, 7);
  const base = [
    { day: "02", amount: -8_790, description: "IFOOD *RESTAURANTE", history: null },
    { day: "03", amount: -21_435, description: "SUPERMERCADO CENTRAL", history: "cat-mercado" },
    { day: "04", amount: -2_150, description: "IFOOD *LANCHONETE", history: null },
    { day: "05", amount: 320_000, description: "SALARIO", history: "cat-salario" },
  ];
  const rules: { pattern: string; categoryId: string }[] = [];
  const imported = new Set<string>();
  const accountOf = new Map<string, string>();
  const suggest = (line: (typeof base)[number]): ImportLine["suggestion"] => {
    const rule = rules.find((r) => line.description.toLowerCase().includes(r.pattern));
    if (rule) return { categoryId: rule.categoryId, source: "rule" };
    return line.history ? { categoryId: line.history, source: "history" } : null;
  };
  const view = (id: string): ImportView => ({
    id,
    version: 1,
    lines: base.map((line, index) => {
      const duplicate = imported.has(`${accountOf.get(id)}/${index + 1}`);
      return {
        number: index + 1,
        date: `${month}-${line.day}`,
        amount: line.amount,
        description: line.description,
        duplicate,
        suggestion: duplicate ? null : suggest(line),
      };
    }),
    skipped: [{ position: 7, message: "A data não foi entendida." }],
  });
  return {
    mock: true,
    async upload(accountId) {
      const id = `importacao-${accountOf.size + 1}`;
      accountOf.set(id, accountId);
      return { ok: true, value: view(id) };
    },
    async get(id) {
      return { ok: true, value: view(id) };
    },
    async confirm(id, { exclude }) {
      const fresh = view(id).lines.filter((line) => !line.duplicate);
      const entering = fresh.filter((line) => !exclude.includes(line.number));
      for (const line of entering) imported.add(`${accountOf.get(id)}/${line.number}`);
      return {
        ok: true,
        value: {
          created: entering.length,
          duplicates: base.length - fresh.length,
          excluded: fresh.length - entering.length,
        },
      };
    },
    async createRule(pattern, categoryId) {
      rules.push({ pattern: pattern.toLowerCase(), categoryId });
      return { ok: true, value: null };
    },
  };
}

export function importsClient(today: string): ImportsClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return httpImportsClient;
  return createMockImportsClient(today);
}
