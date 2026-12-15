// Formato único de erro da API (RNF-API-04). Web e app mostram `message` para a pessoa.
export interface FieldError {
  field: string;
  message: string;
}

export interface ErrorResponse {
  code: string;
  message: string;
  fields?: FieldError[];
}
