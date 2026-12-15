import { existsSync } from "node:fs";

// No computador de cada um, as variáveis vêm do apps/api/.env. Na hospedagem, do painel do Render.
// Importado antes de tudo no main.ts, porque o AppModule lê as variáveis ao carregar.
if (existsSync(".env")) process.loadEnvFile(".env");
