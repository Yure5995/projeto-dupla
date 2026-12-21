import { Global, Module } from "@nestjs/common";

import { SecurityAuditService } from "./security-audit.service";

/**
 * Log de auditoria de segurança (M7-03). Global: qualquer área injeta o `SecurityAuditService` sem
 * importar este módulo, como o banco. Só a área de auditoria mexe na tabela.
 */
@Global()
@Module({
  providers: [SecurityAuditService],
  exports: [SecurityAuditService],
})
export class SecurityAuditModule {}
