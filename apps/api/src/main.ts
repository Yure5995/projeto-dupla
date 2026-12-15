import "./load-env";
import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { readEnv } from "./config/env";
import { setupApp } from "./setup-app";

async function bootstrap(): Promise<void> {
  const env = readEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  setupApp(app, env);
  await app.listen(env.PORT);
}

void bootstrap();
