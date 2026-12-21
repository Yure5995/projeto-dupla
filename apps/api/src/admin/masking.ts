import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { Response } from "express";
import { map, type Observable } from "rxjs";

import { isAdminRoute } from "./admin-route";

export const maskEmail = (email: string) =>
  `${email.slice(0, 1)}***${email.slice(email.lastIndexOf("@"))}`;
const maskPhone = (phone: string) => `***${phone.slice(-4)}`;
const maskCpf = (cpf: string) => `***${cpf.slice(-2)}`;
const maskName = (name: string) => `${name.slice(0, 1)}***`;

/** Pelo fim do nome do campo: `email`, `newEmail` e `emails` caem na mesma regra. */
const MASKS: readonly [RegExp, (value: string) => string][] = [
  [/emails?$/i, maskEmail],
  [/phones?$/i, maskPhone],
  [/cpfs?$/i, maskCpf],
  [/personNames?$/i, maskName],
];

/** Dado que sai sem máscara. Só o `RevealService` cria, depois de gravar na auditoria. */
export class Revealed<T extends object> {
  constructor(private readonly data: T) {}

  toJSON(): T {
    return this.data;
  }
}

/** Copia a resposta com os dados pessoais mascarados. Datas e outros objetos passam como estão. */
export function maskPersonalData(value: unknown, mask?: (text: string) => string): unknown {
  if (typeof value === "string") return mask ? mask(value) : value;
  if (Array.isArray(value)) return value.map((item) => maskPersonalData(item, mask));
  if (value === null || typeof value !== "object") return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      maskPersonalData(inner, MASKS.find(([pattern]) => pattern.test(key))?.[1]),
    ]),
  );
}

/**
 * Dados mascarados por padrão (RNF-SEG-40): vale para toda rota do painel, sem ninguém lembrar de chamar.
 * Nome de pessoa precisa sair no campo `personName`; `name` fica livre para parceiro, categoria e afins.
 */
@Injectable()
export class AdminResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!isAdminRoute(context)) return next.handle();
    context.switchToHttp().getResponse<Response>().setHeader("Cache-Control", "no-store");
    return next.handle().pipe(map((body: unknown) => maskPersonalData(body)));
  }
}
