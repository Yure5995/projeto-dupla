import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { lerAmbiente } from "./config/ambiente";
import { configurarApp } from "./configurar-app";

async function iniciar(): Promise<void> {
  const ambiente = lerAmbiente();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  configurarApp(app, ambiente);
  await app.listen(ambiente.PORTA);
}

void iniciar();
