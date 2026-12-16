import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "isPublic";

/** Rota aberta, sem login. Toda rota é fechada por padrão (RNF-SEG-13). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
