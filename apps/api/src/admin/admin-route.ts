import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import { PATH_METADATA } from "@nestjs/common/constants";
import type { Request } from "express";

export interface AdminContext {
  adminId: string;
  userId: string;
  sessionId: string;
  /** Falso entre o código do e-mail e o do app autenticador. */
  secondFactor: boolean;
  /** Quando a sessão acaba se ninguém usar. */
  expiresAt: Date;
}

const BEFORE_SECOND_FACTOR = "adminBeforeSecondFactor";

/** Só para as rotas que completam o segundo fator. Todas as outras do painel exigem ele pronto. */
export const BeforeSecondFactor = () => SetMetadata(BEFORE_SECOND_FACTOR, true);

export const allowsBeforeSecondFactor = (context: ExecutionContext): boolean =>
  Reflect.getMetadata(BEFORE_SECOND_FACTOR, context.getHandler()) === true;

/**
 * Rota sob `/v1/admin`? Olha o endereço declarado na rota, e não o que veio no pedido: maiúscula, barra a mais
 * ou letra codificada na URL não mudam a resposta.
 */
export function isAdminRoute(context: ExecutionContext): boolean {
  const pathsOf = (target: object): string[] =>
    [Reflect.getMetadata(PATH_METADATA, target) as string | string[] | undefined]
      .flat()
      .map((path) => path ?? "");
  return pathsOf(context.getClass()).some((base) =>
    pathsOf(context.getHandler()).some(
      (sub) => `${base}/${sub}`.split("/").find(Boolean)?.toLowerCase() === "admin",
    ),
  );
}

/** O admin da sessão, nas rotas do painel. */
export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminContext =>
    context.switchToHttp().getRequest<Request & { admin?: AdminContext }>().admin!,
);
