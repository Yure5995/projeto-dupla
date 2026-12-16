// Textos da área de importação, para a pessoa ler. A M3-16 devolve estes na prévia e nos erros.
import type { SkipReason, StatementError } from "./statement";

export const STATEMENT_ERROR_TEXTS: Record<StatementError, string> = {
  not_text: "Esse arquivo não é um extrato em texto. Envie o OFX ou o CSV que o banco gerou.",
  not_ofx: "Esse arquivo não parece um OFX. Confira se escolheu o arquivo certo ou envie como CSV.",
  unsafe_xml:
    "Esse arquivo tem um conteúdo que não aceitamos por segurança. Baixe o extrato de novo no banco.",
  empty: "Não achamos nenhum lançamento nesse arquivo.",
  too_many_lines:
    "Esse arquivo tem lançamentos demais para uma vez. Baixe um período menor no banco.",
  bad_columns: "Escolha colunas diferentes para a data, o valor e a descrição.",
};

export const SKIP_REASON_TEXTS: Record<SkipReason, string> = {
  invalid_date: "A data não foi entendida.",
  invalid_amount: "O valor não foi entendido.",
  zero_amount: "O valor é zero.",
  missing_column: "Faltam colunas nessa linha.",
};

export const IMPORT_TEXTS = {
  notFound: "Não encontramos essa importação.",
  accountNotFound: "Não encontramos essa conta.",
  accountArchived: "Essa conta está arquivada. Desarquive para importar nela.",
  cardNotAllowed:
    "Extrato de cartão entra pela fatura, não por aqui. Escolha uma conta corrente, poupança ou carteira.",
  fileMissing: "Escolha o arquivo do extrato para enviar.",
  csvNeedsColumns: "Esse arquivo parece um CSV. Diga qual coluna é a data e qual é o valor.",
  nothingToImport: "Nenhuma linha desse extrato foi entendida. Confira as colunas escolhidas.",
  alreadyConfirmed: "Essa importação já foi confirmada.",
  expired: "A prévia venceu. Envie o arquivo de novo.",
  versionConflict: "Essa importação mudou enquanto você olhava. Atualize e tente de novo.",
  alreadyImported:
    "Parte desse extrato acabou de entrar por outra importação. Envie o arquivo de novo.",
  invalidColumn: "Coluna inválida.",
  repeatedLine: "Linha repetida na lista.",
} as const;
