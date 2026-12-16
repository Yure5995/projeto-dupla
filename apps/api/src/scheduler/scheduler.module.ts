import { Global, Module } from "@nestjs/common";

import { SchedulerService } from "./scheduler.service";

/** Agendador único (RNF-DAD-13). Global: qualquer área registra a sua tarefa. */
@Global()
@Module({ providers: [SchedulerService], exports: [SchedulerService] })
export class SchedulerModule {}
