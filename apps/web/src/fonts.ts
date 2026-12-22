import { Nunito } from "next/font/google";

/**
 * Fonte do app (docs/DESIGN.md). O Next baixa o arquivo na compilação e a própria web o serve: o navegador
 * não faz pedido ao Google, e a CSP continua só com 'self'. A Nunito é variável: um arquivo traz todos os pesos.
 */
export const nunito = Nunito({ subsets: ["latin"], display: "swap", variable: "--font-nunito" });
