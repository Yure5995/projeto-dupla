import { createHash } from "node:crypto";

import { HttpStatus, Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { ApiError } from "./api-error";

type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];

/** Por quanto tempo a mesma chave devolve a mesma resposta. */
const KEY_TTL_MS = 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;

export const IDEMPOTENCY_TEXTS = {
  invalidKey:
    "Chave de idempotência inválida: use de 8 a 128 letras, números, '-', '_', '.' ou ':'.",
  keyReused: "Essa chave já foi usada para outro pedido. Gere uma chave nova.",
} as const;

export interface IdempotentRequest {
  userId: string;
  key: string | undefined;
  method: string;
  path: string;
  body: unknown;
}

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

/**
 * Chave de idempotência dos POST que mexem em dinheiro (RNF-DAD-07). A chave é gravada **na mesma
 * transação** do trabalho: clique duplo ou nova tentativa de rede devolvem a primeira resposta, e duas
 * chamadas ao mesmo tempo não fazem o trabalho duas vezes (a segunda espera o índice único e repete a
 * resposta da primeira). Se o trabalho falha, a chave some junto e a pessoa pode tentar de novo.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(
    request: IdempotentRequest,
    status: number,
    work: (tx: Tx) => Promise<T>,
  ): Promise<IdempotentResult<T>> {
    if (request.key === undefined) {
      return { status, body: await this.prisma.$transaction(work), replayed: false };
    }
    if (!KEY_PATTERN.test(request.key)) {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        "invalid_idempotency_key",
        IDEMPOTENCY_TEXTS.invalidKey,
      );
    }
    const requestHash = hashRequest(request);

    for (let attempt = 0; attempt < 2; attempt++) {
      const stored = await this.findValid(request.userId, request.key);
      if (stored) return this.replay<T>(stored, request, requestHash);
      try {
        const body = await this.prisma.$transaction(async (tx) => {
          const row = await tx.idempotencyKey.create({
            data: {
              userId: request.userId,
              key: request.key!,
              method: request.method,
              path: request.path,
              requestHash,
              expiresAt: new Date(Date.now() + KEY_TTL_MS),
            },
          });
          const result = await work(tx);
          await tx.idempotencyKey.update({
            where: { id: row.id },
            data: { statusCode: status, responseBody: result as Prisma.InputJsonValue },
          });
          return result;
        });
        return { status, body, replayed: false };
      } catch (error) {
        // Outra chamada com a mesma chave gravou primeiro: volta e repete a resposta dela.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
          throw error;
        }
      }
    }
    const stored = await this.findValid(request.userId, request.key);
    if (!stored) throw new Error("Chave de idempotência sumiu entre duas leituras.");
    return this.replay<T>(stored, request, requestHash);
  }

  private async findValid(userId: string, key: string) {
    const row = await this.prisma.idempotencyKey.findUnique({
      where: { userId_key: { userId, key } },
    });
    if (row && row.expiresAt <= new Date()) {
      await this.prisma.idempotencyKey.deleteMany({ where: { id: row.id } });
      return null;
    }
    return row;
  }

  private replay<T>(
    stored: {
      method: string;
      path: string;
      requestHash: Uint8Array;
      statusCode: number | null;
      responseBody: unknown;
    },
    request: IdempotentRequest,
    requestHash: Uint8Array,
  ): IdempotentResult<T> {
    const same =
      stored.method === request.method &&
      stored.path === request.path &&
      Buffer.from(stored.requestHash).equals(Buffer.from(requestHash));
    if (!same || stored.statusCode === null) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "idempotency_key_reused",
        IDEMPOTENCY_TEXTS.keyReused,
      );
    }
    return { status: stored.statusCode, body: stored.responseBody as T, replayed: true };
  }
}

function hashRequest(request: IdempotentRequest): Uint8Array<ArrayBuffer> {
  const canonical = `${request.method} ${request.path}\n${stableJson(request.body ?? null)}`;
  return new Uint8Array(createHash("sha256").update(canonical).digest());
}

/** JSON com as chaves em ordem, para o mesmo corpo dar o mesmo hash. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
