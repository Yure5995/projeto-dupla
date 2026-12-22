/**
 * Modo de exemplo: a web fora de produção e sem `NEXT_PUBLIC_AUTH_API=1` mostra dados inventados, em vez dos
 * da API. É a mesma checagem dos clientes de cada área.
 */
export const isPreview =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_AUTH_API !== "1";
