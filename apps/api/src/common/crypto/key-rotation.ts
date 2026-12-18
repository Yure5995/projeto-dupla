import { type PrismaClient, Prisma } from "../../generated/prisma/client";
import { ENCRYPTED_FIELDS, type EncryptedField } from "./encrypted-fields";
import type { FieldCipher } from "./field-cipher";

const BATCH = 500;

export interface FieldReport {
  field: string;
  /** Valores que abriram com as chaves informadas. */
  opened: number;
  /** Valores cifrados de novo com a chave atual. */
  rotated: number;
  /** Ids das linhas que não abriram. Nunca o conteúdo. */
  failedIds: string[];
  /** Valores que ainda estão numa chave antiga depois da passada. */
  pending: number;
}

interface Row {
  id: string;
  owner: string;
  payload: Uint8Array;
}

/**
 * Abre todos os campos cifrados e, com `write`, cifra de novo com a chave atual o que está numa antiga
 * (RNF-SEG-02). Pode rodar com a API no ar e pode rodar de novo: cada gravação só vale se o valor ainda
 * for o que foi lido, então uma edição feita no meio do caminho não se perde. Usa SQL direto para não mexer
 * em `updated_at` nem na versão do lançamento.
 */
export async function rotateEncryptedFields(
  prisma: PrismaClient,
  cipher: FieldCipher,
  { write }: { write: boolean },
): Promise<FieldReport[]> {
  const reports: FieldReport[] = [];
  for (const field of ENCRYPTED_FIELDS) {
    reports.push(await rotateField(prisma, cipher, field, write));
  }
  return reports;
}

/** A chave antiga só pode sair quando tudo abriu e nada ficou nela. */
export const isFullyRotated = (reports: FieldReport[]) =>
  reports.every((r) => r.failedIds.length === 0 && r.pending === 0);

async function rotateField(
  prisma: PrismaClient,
  cipher: FieldCipher,
  field: EncryptedField,
  write: boolean,
): Promise<FieldReport> {
  const report: FieldReport = {
    field: field.name,
    opened: 0,
    rotated: 0,
    failedIds: [],
    pending: 0,
  };
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT id::text AS id, ${field.owner}::text AS owner, ${field.payload} AS payload
      FROM ${field.table}
      WHERE ${field.payload} IS NOT NULL AND id > ${after}::uuid
      ORDER BY ${field.table}.id
      LIMIT ${BATCH}`);
    if (rows.length === 0) break;
    after = rows[rows.length - 1]!.id;

    for (const row of rows) {
      const context = field.context(row.owner);
      let plaintext: string;
      try {
        plaintext = cipher.decrypt(row.payload, context);
      } catch {
        report.failedIds.push(row.id);
        continue;
      }
      report.opened += 1;
      if (!write || !cipher.needsRotation(row.payload)) continue;
      report.rotated += await prisma.$executeRaw(Prisma.sql`
        UPDATE ${field.table} SET ${field.assign(cipher.encrypt(plaintext, context))}
        WHERE id = ${row.id}::uuid AND ${field.payload} = ${row.payload}`);
    }
  }

  // Contado no banco, e não na passada: pega também o que a API gravou enquanto isso.
  // A versão da chave ocupa só o 1º byte do valor cifrado, por isso o `substring` compara um byte.
  // Isso vale enquanto a versão for de 1 a 255 (limite do `field-cipher.ts`); subir o limite muda aqui.
  const [left] = await prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
    SELECT count(*) AS count FROM ${field.table}
    WHERE substring(${field.payload} from 1 for 1) <> ${Buffer.of(cipher.currentVersion)}`);
  report.pending = Number(left!.count);
  return report;
}
