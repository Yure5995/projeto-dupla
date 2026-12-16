import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { motorVersion } from "../src/index.js";

describe("versão do motor", () => {
  it("é a mesma do package.json", () => {
    expect(motorVersion).toBe(packageJson.version);
  });
});
