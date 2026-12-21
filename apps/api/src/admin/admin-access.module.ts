import { Module } from "@nestjs/common";

import { AdminSessionsService } from "./admin-sessions.service";

/** Só a conferência da sessão do painel, para o guarda de login usar sem depender das rotas. */
@Module({ providers: [AdminSessionsService], exports: [AdminSessionsService] })
export class AdminAccessModule {}
