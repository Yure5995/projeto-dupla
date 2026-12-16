import { defineConfig } from "vitest/config";

// RNF-MOT-05: o motor precisa de 90% ou mais de cobertura. Abaixo disso o `pnpm test` falha, e o CI também.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    coverage: {
      enabled: true,
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text-summary"],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
