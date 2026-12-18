import { createHash } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { CategoryRulesService } from "../category-rules/category-rules.service";
import type { Suggestion } from "../category-rules/category-rules.service";
import { PrismaService } from "../database/prisma.service";
import { EntriesService } from "../entries/entries.service";
import { Prisma } from "../generated/prisma/client";
import { readCsv } from "./csv";
import { ImportErrors } from "./imports.errors";
import type { ConfirmInput, UploadInput } from "./imports.schemas";
import { SKIP_REASON_TEXTS } from "./imports.texts";
import { readOfx } from "./ofx";
import { decodeStatement } from "./statement";
import type { SkippedLine, SkipReason, StatementLine, StatementResult } from "./statement";

/** O máximo de um arquivo de extrato (RNF-SEG-23). */
export const MAX_STATEMENT_BYTES = 10 * 1024 * 1024;
/** A prévia vale por um dia; depois a pessoa envia o arquivo de novo. */
export const PREVIEW_TTL_MS = 24 * 60 * 60 * 1000;
/** Muitas linhas criam muitos lançamentos numa transação só: o padrão de 5 s do Prisma é pouco. */
const CONFIRM_TIMEOUT_MS = 120_000;

/** Linha guardada na prévia. A impressão digital não sai da API. */
interface StoredLine extends StatementLine {
  number: number;
  fingerprint: string;
}

export interface ImportLineView {
  /** Ordem entre as linhas lidas, a 1ª é 1. É o número que a confirmação usa para deixar uma de fora. */
  number: number;
  date: string;
  amount: number;
  description: string | null;
  /** Já entrou nesta conta por outra importação (ou repete uma linha anterior do arquivo): não será criada. */
  duplicate: boolean;
  /** Categoria sugerida (RF-LAN-04), só na prévia e só para linha nova. A pessoa confirma ou corrige. */
  suggestion: Suggestion | null;
}

export interface ImportView {
  id: string;
  accountId: string;
  format: "ofx" | "csv";
  status: "preview" | "confirmed";
  version: number;
  createdAt: string;
  expiresAt: string;
  confirmedAt: string | null;
  lines: ImportLineView[];
  /** Linhas que o leitor não entendeu. `position` é a linha do arquivo (CSV) ou a transação (OFX). */
  skipped: { position: number; reason: SkipReason; message: string }[];
  /** Só as linhas novas: o que a confirmação criaria. Centavos. */
  summary: { lines: number; duplicates: number; income: number; expense: number };
}

export interface ConfirmView {
  import: ImportView;
  created: number;
  duplicates: number;
  excluded: number;
  /** Criadas com categoria, e quantas dessas a pessoa corrigiu em relação à sugestão. */
  categorized: number;
  corrected: number;
}

/** Arquivo recebido pelo envio (o que o multer entrega em memória). */
export interface UploadedStatement {
  buffer: Buffer;
  size: number;
}

type Db = Prisma.TransactionClient | PrismaService;
type ImportRow = Prisma.StatementImportGetPayload<object>;

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const looksLikeOfx = (text: string) => /OFXHEADER|<OFX>/i.test(text);
const expired = (createdAt: Date) => Date.now() - createdAt.getTime() > PREVIEW_TTL_MS;

/**
 * Impressão digital de cada linha, para o mesmo extrato não entrar duas vezes (RF-LAN-05).
 * Com o identificador do banco (OFX), é ele. Sem (CSV), data, valor e descrição, mais quantas vezes essa
 * mesma combinação já apareceu antes no arquivo: duas compras iguais no mesmo dia continuam sendo duas.
 */
export function fingerprints(lines: StatementLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    if (line.bankId !== null) return sha256(`bank\n${line.bankId}`);
    const key = `${line.date}\n${String(line.amount)}\n${line.description ?? ""}`;
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    return sha256(`line\n${key}\n${String(occurrence)}`);
  });
}

/**
 * Importação de extrato (M3-16, RF-LAN-03, RF-LAN-05). Enviar guarda a prévia; confirmar cria os lançamentos
 * pelo serviço de lançamentos, que confere a conta e grava o histórico de cada um.
 */
@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entries: EntriesService,
    private readonly usage: UsageEventsService,
    private readonly rules: CategoryRulesService,
  ) {}

  /** Lê o extrato e guarda a prévia. Nada vira lançamento ainda. */
  async upload(
    userId: string,
    file: UploadedStatement | undefined,
    input: UploadInput,
  ): Promise<ImportView> {
    if (!file || file.size === 0) throw ImportErrors.fileMissing();
    const spaceId = await this.entries.spaceOf(userId);
    await this.checkAccount(spaceId, input.accountId);

    // Conferido pelo conteúdo, não pela extensão (RNF-SEG-23).
    const text = decodeStatement(file.buffer);
    if (text === null) throw ImportErrors.statement("not_text");
    const format = looksLikeOfx(text) ? "ofx" : "csv";
    const result = format === "ofx" ? readOfx(text) : this.readCsv(text, input);
    if (!result.ok) throw ImportErrors.statement(result.error);
    if (result.lines.length === 0) throw ImportErrors.nothingToImport();

    const prints = fingerprints(result.lines);
    const lines: StoredLine[] = result.lines.map((line, index) => ({
      ...line,
      number: index + 1,
      fingerprint: prints[index]!,
    }));

    // Prévia vencida não serve para nada: sai quando entra uma nova.
    await this.prisma.statementImport.deleteMany({
      where: {
        spaceId,
        status: "preview",
        createdAt: { lt: new Date(Date.now() - PREVIEW_TTL_MS) },
      },
    });
    const row = await this.prisma.statementImport.create({
      data: {
        spaceId,
        accountId: input.accountId,
        format,
        fileHash: sha256(file.buffer),
        lines: lines as unknown as Prisma.InputJsonValue,
        skipped: result.skipped as unknown as Prisma.InputJsonValue,
      },
    });
    return this.view(this.prisma, row);
  }

  async get(userId: string, id: string): Promise<ImportView> {
    const spaceId = await this.entries.spaceOf(userId);
    const row = await this.prisma.statementImport.findFirst({ where: { id, spaceId } });
    if (!row) throw ImportErrors.notFound();
    return this.view(this.prisma, row);
  }

  /** Cria os lançamentos das linhas novas, tudo numa transação só: ou entra o extrato todo, ou nada. */
  async confirm(userId: string, id: string, input: ConfirmInput): Promise<ConfirmView> {
    const spaceId = await this.entries.spaceOf(userId);
    const excluded = new Set(input.exclude ?? []);
    const corrections = new Map((input.categories ?? []).map((c) => [c.number, c.categoryId]));

    const outcome = await this.prisma
      .$transaction(
        async (tx) => {
          const row = await tx.statementImport.findFirst({ where: { id, spaceId } });
          if (!row) throw ImportErrors.notFound();
          if (row.status === "confirmed") throw ImportErrors.alreadyConfirmed();
          if (expired(row.createdAt)) throw ImportErrors.expired();

          const marked = await tx.statementImport.updateMany({
            where: { id, version: input.version, status: "preview" },
            data: { status: "confirmed", confirmedAt: new Date(), version: { increment: 1 } },
          });
          if (marked.count === 0) throw ImportErrors.versionConflict();

          const lines = row.lines as unknown as StoredLine[];
          const duplicates = await this.duplicateNumbers(tx, row.accountId, lines);
          const suggestions = await this.suggestions(tx, spaceId, lines, duplicates);
          const items: Prisma.ImportedItemCreateManyInput[] = [];
          let excludedCount = 0;
          let categorized = 0;
          let corrected = 0;
          for (const line of lines) {
            if (duplicates.has(line.number)) continue;
            if (excluded.has(line.number)) {
              excludedCount += 1;
              continue;
            }
            const suggested = suggestions.get(line.number)?.categoryId ?? null;
            const categoryId = corrections.has(line.number)
              ? (corrections.get(line.number) ?? null)
              : suggested;
            if (categoryId !== null) categorized += 1;
            if (corrections.has(line.number) && categoryId !== suggested) corrected += 1;
            // A categoria corrigida passa pelas mesmas conferências do lançamento à mão (tipo, oculta).
            const entry = await this.entries.createInTx(tx, spaceId, userId, {
              kind: line.amount > 0 ? "income" : "expense",
              amount: Math.abs(line.amount),
              date: line.date,
              accountId: row.accountId,
              ...(line.description !== null ? { description: line.description } : {}),
              ...(categoryId !== null ? { categoryId } : {}),
            });
            items.push({
              importId: row.id,
              accountId: row.accountId,
              fingerprint: line.fingerprint,
              entryId: entry.id,
            });
          }
          if (items.length > 0) await tx.importedItem.createMany({ data: items });

          const saved = await tx.statementImport.findUniqueOrThrow({ where: { id } });
          return {
            format: row.format,
            view: {
              import: await this.view(tx, saved),
              created: items.length,
              duplicates: duplicates.size,
              excluded: excludedCount,
              categorized,
              corrected,
            },
          };
        },
        { timeout: CONFIRM_TIMEOUT_MS },
      )
      .catch((error: unknown) => {
        // Outra importação com as mesmas linhas confirmou ao mesmo tempo: nada desta entrou.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw ImportErrors.alreadyImported();
        }
        throw error;
      });

    await this.usage.track("statement_imported", {
      format: outcome.format,
      created: outcome.view.created,
      duplicates: outcome.view.duplicates,
      excluded: outcome.view.excluded,
      categorized: outcome.view.categorized,
      corrected: outcome.view.corrected,
    });
    return outcome.view;
  }

  private readCsv(text: string, input: UploadInput): StatementResult {
    if (input.dateColumn === undefined || input.amountColumn === undefined) {
      throw ImportErrors.csvNeedsColumns();
    }
    return readCsv(text, {
      dateColumn: input.dateColumn,
      amountColumn: input.amountColumn,
      hasHeader: input.hasHeader ?? true,
      ...(input.descriptionColumn !== undefined
        ? { descriptionColumn: input.descriptionColumn }
        : {}),
      ...(input.delimiter ? { delimiter: input.delimiter } : {}),
      ...(input.dateFormat ? { dateFormat: input.dateFormat } : {}),
      ...(input.decimalSeparator ? { decimalSeparator: input.decimalSeparator } : {}),
    });
  }

  /** Conta do espaço, ativa e que não é cartão: compra no cartão entra pela fatura (M2-09). */
  private async checkAccount(spaceId: string, accountId: string): Promise<void> {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, spaceId },
      select: { kind: true, archivedAt: true },
    });
    // Conta de outra pessoa conta como "não existe".
    if (!account) throw ImportErrors.accountNotFound();
    if (account.archivedAt) throw ImportErrors.accountArchived();
    if (account.kind === "credit_card") throw ImportErrors.cardNotAllowed();
  }

  /** Linhas que não serão criadas: já entraram na conta, ou repetem uma linha anterior do arquivo. */
  private async duplicateNumbers(
    db: Db,
    accountId: string,
    lines: StoredLine[],
  ): Promise<Set<number>> {
    const found = await db.importedItem.findMany({
      where: { accountId, fingerprint: { in: lines.map((l) => l.fingerprint) } },
      select: { fingerprint: true },
    });
    const taken = new Set(found.map((f) => f.fingerprint));
    const numbers = new Set<number>();
    for (const line of lines) {
      if (taken.has(line.fingerprint)) numbers.add(line.number);
      else taken.add(line.fingerprint);
    }
    return numbers;
  }

  /** Sugestão de categoria das linhas novas, pelo número da linha. */
  private async suggestions(
    db: Db,
    spaceId: string,
    lines: StoredLine[],
    duplicates: Set<number>,
  ): Promise<Map<number, Suggestion>> {
    const fresh = lines.filter((line) => !duplicates.has(line.number));
    const found = await this.rules.suggest(
      db,
      spaceId,
      fresh.map((line) => ({
        description: line.description,
        kind: line.amount > 0 ? "income" : "expense",
      })),
    );
    const result = new Map<number, Suggestion>();
    fresh.forEach((line, index) => {
      const suggestion = found[index];
      if (suggestion) result.set(line.number, suggestion);
    });
    return result;
  }

  private async view(db: Db, row: ImportRow): Promise<ImportView> {
    const lines = row.lines as unknown as StoredLine[];
    const skipped = row.skipped as unknown as SkippedLine[];
    // Depois de confirmada, as linhas que entraram já estão na tabela: a marca de repetida é só da prévia.
    const duplicates =
      row.status === "preview"
        ? await this.duplicateNumbers(db, row.accountId, lines)
        : new Set<number>();
    const suggestions =
      row.status === "preview"
        ? await this.suggestions(db, row.spaceId, lines, duplicates)
        : new Map<number, Suggestion>();
    const summary = { lines: 0, duplicates: duplicates.size, income: 0, expense: 0 };
    for (const line of lines) {
      if (duplicates.has(line.number)) continue;
      summary.lines += 1;
      if (line.amount > 0) summary.income += line.amount;
      else summary.expense -= line.amount;
    }
    return {
      id: row.id,
      accountId: row.accountId,
      format: row.format,
      status: row.status,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      expiresAt: new Date(row.createdAt.getTime() + PREVIEW_TTL_MS).toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      lines: lines.map((line) => ({
        number: line.number,
        date: line.date,
        amount: line.amount,
        description: line.description,
        duplicate: duplicates.has(line.number),
        suggestion: suggestions.get(line.number) ?? null,
      })),
      skipped: skipped.map((s) => ({ ...s, message: SKIP_REASON_TEXTS[s.reason] })),
      summary,
    };
  }
}
