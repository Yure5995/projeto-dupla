import { CPF_CONTEXT, EMAIL_CONTEXT } from "../../auth/auth.constants";
import { Prisma } from "../../generated/prisma/client";
import type { Bytes } from "./field-cipher";

/** Observação do lançamento: presa ao espaço, então copiada para outro espaço ela não abre. */
export const notesContext = (spaceId: string) => `entries.notes:${spaceId}`;

/** Mensagem da conversa com o assistente (M5-04): presa à pessoa dona da conversa. */
export const aiMessageContext = (userId: string) => `ai_messages.content:${userId}`;

/** Resposta guardada pela chave de idempotência: presa à pessoa que fez o pedido. */
export const storedResponseContext = (userId: string) => `idempotency_keys.response:${userId}`;

/** O que foi enviado ao parceiro (M4-12): preso à pessoa. */
export const partnerLeadContext = (userId: string) => `partner_leads.payload:${userId}`;

/** Segredo do app autenticador do painel: preso à conta do admin. */
export const totpSecretContext = (userId: string) => `admins.totp_secret:${userId}`;

export interface EncryptedField {
  /** "tabela.coluna", como aparece no relatório da rotação. */
  name: string;
  table: Prisma.Sql;
  /** Expressão que devolve o valor cifrado em `bytea` (nulo quando não há nada cifrado). */
  payload: Prisma.Sql;
  /** De quem é o valor, para montar o contexto. */
  owner: Prisma.Sql;
  context: (owner: string) => string;
  assign: (sealed: Bytes) => Prisma.Sql;
}

const bytesColumn = (
  table: string,
  column: string,
  owner: string,
  context: EncryptedField["context"],
): EncryptedField => ({
  name: `${table}.${column}`,
  table: Prisma.raw(table),
  payload: Prisma.raw(column),
  owner: Prisma.raw(owner),
  context,
  assign: (sealed) => Prisma.sql`${Prisma.raw(column)} = ${sealed}`,
});

/**
 * Todos os campos cifrados do banco. A rotação de chave (`src/scripts/rotate-keys.ts`) passa só por eles:
 * **campo cifrado novo entra aqui no mesmo PR**, senão deixa de abrir quando a chave antiga sair.
 * O teste `key-rotation.test.ts` falha se uma coluna `*_ciphertext` ficar de fora.
 */
export const ENCRYPTED_FIELDS: readonly EncryptedField[] = [
  bytesColumn("users", "email_ciphertext", "id", () => EMAIL_CONTEXT),
  bytesColumn("users", "cpf_ciphertext", "id", () => CPF_CONTEXT),
  bytesColumn("email_changes", "new_email_ciphertext", "user_id", () => EMAIL_CONTEXT),
  bytesColumn("entries", "notes_ciphertext", "space_id", notesContext),
  bytesColumn("ai_messages", "content_ciphertext", "user_id", aiMessageContext),
  bytesColumn("partner_leads", "payload_ciphertext", "user_id", partnerLeadContext),
  bytesColumn("admins", "totp_secret_ciphertext", "user_id", totpSecretContext),
  {
    // Cifrado em base64 dentro do JSON. Linha antiga, com a resposta em objeto, não é cifrada: fica de fora.
    name: "idempotency_keys.response_body",
    table: Prisma.raw("idempotency_keys"),
    payload: Prisma.raw(
      "CASE WHEN jsonb_typeof(response_body) = 'string' THEN decode(response_body #>> '{}', 'base64') END",
    ),
    owner: Prisma.raw("user_id"),
    context: storedResponseContext,
    assign: (sealed) =>
      Prisma.sql`response_body = to_jsonb(${Buffer.from(sealed).toString("base64")}::text)`,
  },
];
