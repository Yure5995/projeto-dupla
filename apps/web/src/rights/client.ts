// Cliente dos direitos do titular (rotas do M7-11: `/v1/me/identity-code`, `/v1/me/export` e
// `/v1/me/deletion`). Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em
// memória que aceita o código 123456.
import { fetchWithSession } from "../auth/session-fetch";
import { call, type CsvFile, type Result } from "../entries/client";
import { rightsCopy } from "./copy";

export type IdentityPurpose = "data_export" | "account_deletion";
export type ExportFormat = "json" | "csv";

export interface DeletionView {
  status: "none" | "scheduled";
  effectiveAt: string | null;
}

export interface RightsClient {
  readonly mock: boolean;
  /** Manda o código novo para o e-mail da conta. */
  requestCode(purpose: IdentityPurpose): Promise<Result<{ expiresInSeconds: number }>>;
  /** Cópia de todos os dados. O código vale para um arquivo só. */
  exportData(code: string, format: ExportFormat): Promise<Result<CsvFile>>;
  deletion(): Promise<Result<DeletionView>>;
  /** Marca a exclusão para 24 h depois. */
  confirmDeletion(code: string): Promise<Result<{ effectiveAt: string }>>;
  cancelDeletion(): Promise<Result<null>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

// O arquivo vem por `fetch` (é um POST com o código), e um erro aparece na tela com a frase da API.
async function download(code: string, format: ExportFormat): Promise<Result<CsvFile>> {
  let response: Response;
  try {
    response = await fetchWithSession("/api/v1/me/export", {
      method: "POST",
      credentials: "include",
      headers: { "X-Requested-With": "rumo", "Content-Type": "application/json" },
      body: JSON.stringify({ code, format }),
    });
  } catch {
    return { ok: false, message: unexpected };
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { message?: unknown } | null;
    return { ok: false, message: typeof data?.message === "string" ? data.message : unexpected };
  }
  const today = new Date().toISOString().slice(0, 10);
  const named = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
  return {
    ok: true,
    value: {
      blob: await response.blob(),
      fileName: named?.[1] ?? `rumo-meus-dados-${today}.${format}`,
    },
  };
}

export const httpRightsClient: RightsClient = {
  mock: false,
  requestCode: (purpose) => call("POST", "/me/identity-code", { purpose }),
  exportData: download,
  deletion: () => call("GET", "/me/deletion"),
  confirmDeletion: (code) => call("POST", "/me/deletion", { code }),
  cancelDeletion: () => call("DELETE", "/me/deletion"),
};

export const mockRightsCode = "123456";
const DAY_MS = 86_400_000;

/** Mock em memória. Some ao recarregar a página. */
export function createMockRightsClient(now: () => Date = () => new Date()): RightsClient {
  let effectiveAt: string | null = null;
  const pending = new Set<IdentityPurpose>();
  const spend = (purpose: IdentityPurpose, code: string) => {
    if (!pending.has(purpose) || code !== mockRightsCode) return false;
    pending.delete(purpose);
    return true;
  };
  return {
    mock: true,
    async requestCode(purpose) {
      pending.add(purpose);
      return { ok: true, value: { expiresInSeconds: 600 } };
    },
    async exportData(code, format) {
      if (!spend("data_export", code)) return { ok: false, message: rightsCopy.wrongCode };
      const content =
        format === "csv"
          ? "Tabela;Registro;Campo;Valor\nusers;1;name;Ana Souza\n"
          : JSON.stringify({ format: "rumo-export/1", users: [{ name: "Ana Souza" }] }, null, 2);
      const day = now().toISOString().slice(0, 10);
      return {
        ok: true,
        value: {
          blob: new Blob([content], { type: format === "csv" ? "text/csv" : "application/json" }),
          fileName: `rumo-meus-dados-${day}.${format}`,
        },
      };
    },
    async deletion() {
      return {
        ok: true,
        value: effectiveAt ? { status: "scheduled", effectiveAt } : { status: "none", effectiveAt },
      };
    },
    async confirmDeletion(code) {
      if (!spend("account_deletion", code)) return { ok: false, message: rightsCopy.wrongCode };
      effectiveAt = new Date(now().getTime() + DAY_MS).toISOString();
      return { ok: true, value: { effectiveAt } };
    },
    async cancelDeletion() {
      effectiveAt = null;
      return { ok: true, value: null };
    },
  };
}

export function rightsClient(): RightsClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpRightsClient : createMockRightsClient();
}
