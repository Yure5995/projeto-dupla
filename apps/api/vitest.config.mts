import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// O SWC é necessário para os decorators do Nest (emitDecoratorMetadata).
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    env: { NODE_ENV: "test", NIVEL_LOG: "silent" },
  },
  plugins: [swc.vite({ module: { type: "es6" } })],
});
