import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// O SWC é necessário para os decorators do Nest (emitDecoratorMetadata).
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    globalSetup: ["test/global-setup.ts"],
    // Um arquivo por vez: todos usam o mesmo banco de teste.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: { NODE_ENV: "test", LOG_LEVEL: "silent", MAIL_TRANSPORT: "memory", TRUST_PROXY: "1" },
  },
  plugins: [swc.vite({ module: { type: "es6" } })],
});
