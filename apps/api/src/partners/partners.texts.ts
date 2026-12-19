// Textos da carga de parceiros, para a dupla ler no terminal. Não há tela.
export const PARTNER_TEXTS = {
  invalidKey: "A chave usa letras minúsculas, números e hífen.",
  repeatedKey: "Cada parceiro aparece uma vez só no arquivo.",
  repeatedTerms: "O parceiro tem duas taxas para o mesmo bem na mesma data.",
  fictitiousInProduction: "Parceiro fictício não entra em produção. Nada foi gravado.",
  realEmailInFictitious:
    "Parceiro fictício só aceita e-mail de teste, de domínio reservado (ex.: contato@parceiro.test).",
  kindChanged: (key: string) =>
    `O parceiro "${key}" já existe com outro tipo, ou trocou entre fictício e real. Use outra chave.`,
  pastTerms: (key: string, asset: string, date: string) =>
    `As taxas de "${key}" (${asset}) a partir de ${date} mudariam o passado. Use uma data de hoje em diante.`,
  usage: "Uso: pnpm --filter @rumo/api partners:load <arquivo.json>",
  noDatabase: "Falta a variável DATABASE_URL.",
  done: (r: { partners: number; created: number; updated: number; unchanged: number }) =>
    `Parceiros: ${r.partners}. Taxas: ${r.created} novas, ${r.updated} alteradas, ${r.unchanged} iguais.`,
} as const;
