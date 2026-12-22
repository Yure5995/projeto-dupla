"use client";

import { copy } from "../src/copy";
import { StatusPage } from "../src/status-page";

// Erro inesperado numa tela (#349). O menu continua no lugar e "Tentar de novo" busca a tela outra vez.
// A mensagem técnica não aparece: ela não ajuda a pessoa e pode mostrar detalhes internos.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return <StatusPage {...copy.failure} retry={retry} />;
}
