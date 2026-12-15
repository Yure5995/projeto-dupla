import { Global, Module } from "@nestjs/common";

import { FieldCipher } from "../common/crypto/field-cipher";
import { readEnv } from "../config/env";
import { PrismaService } from "./prisma.service";

/** Banco e criptografia de campos, disponíveis para todos os módulos. */
@Global()
@Module({
  providers: [
    { provide: PrismaService, useFactory: () => new PrismaService(readEnv().DATABASE_URL) },
    { provide: FieldCipher, useFactory: () => FieldCipher.fromEnv(readEnv()) },
  ],
  exports: [PrismaService, FieldCipher],
})
export class DatabaseModule {}
