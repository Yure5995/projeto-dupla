// Formato único de erro da API (RNF-API-04). Web e app mostram `mensagem` para a pessoa.
export interface CampoComErro {
  campo: string;
  mensagem: string;
}

export interface RespostaDeErro {
  codigo: string;
  mensagem: string;
  campos?: CampoComErro[];
}
