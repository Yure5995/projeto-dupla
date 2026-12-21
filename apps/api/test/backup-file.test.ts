import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../scripts/backup-file.mts");
const dir = mkdtempSync(path.join(tmpdir(), "rumo-backup-"));
const at = (name: string) => path.join(dir, name);
const content = Buffer.concat([Buffer.from("PGDMP conta da ana"), randomBytes(300_000)]);
let publicKey = "";

function run(args: string[], input?: Buffer) {
  const result = spawnSync(process.execPath, [script, ...args], {
    ...(input ? { input } : {}),
    env: { ...process.env, BACKUP_PUBLIC_KEY: publicKey },
  });
  return { status: result.status, out: result.stdout.toString(), err: result.stderr.toString() };
}

beforeAll(() => {
  const created = run(["criar-chave", at("chave.pem")]);
  expect(created.status, created.err).toBe(0);
  publicKey = created.out;
  const sealed = run(["fechar", at("banco.rumobkp")], content);
  expect(sealed.status, sealed.err).toBe(0);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("arquivo do backup (RNF-SEG-12)", () => {
  it("fecha só com a chave pública e abre igual com a privada", () => {
    expect(readFileSync(at("banco.rumobkp")).includes("conta da ana")).toBe(false);
    const opened = run(["abrir", at("chave.pem"), at("banco.rumobkp"), at("banco.dump")]);
    expect(opened.status, opened.err).toBe(0);
    expect(readFileSync(at("banco.dump")).equals(content)).toBe(true);
  });

  it("arquivo alterado ou cortado não abre e não deixa sobra", () => {
    const good = readFileSync(at("banco.rumobkp"));
    const changed = Buffer.from(good);
    changed[changed.length - 1_000]! ^= 1;
    for (const bad of [changed, good.subarray(0, -500), good.subarray(0, 5)]) {
      writeFileSync(at("ruim.rumobkp"), bad);
      const opened = run(["abrir", at("chave.pem"), at("ruim.rumobkp"), at("ruim.dump")]);
      expect(opened.status).toBe(1);
      expect(existsSync(at("ruim.dump"))).toBe(false);
      expect(existsSync(at("ruim.dump.parcial"))).toBe(false);
    }
  });

  it("outra chave não abre", () => {
    expect(run(["criar-chave", at("outra.pem")]).status).toBe(0);
    const opened = run(["abrir", at("outra.pem"), at("banco.rumobkp"), at("x.dump")]);
    expect(opened.status).toBe(1);
    expect(opened.err).toContain("não abre este backup");
  });

  it("cópia vazia é erro, e não um backup", () => {
    const sealed = run(["fechar", at("vazio.rumobkp")], Buffer.alloc(0));
    expect(sealed.status).toBe(1);
    expect(existsSync(at("vazio.rumobkp"))).toBe(false);
  });

  it("não passa por cima de uma chave que já existe", () => {
    const before = readFileSync(at("chave.pem"), "utf8");
    expect(run(["criar-chave", at("chave.pem")]).status).toBe(1);
    expect(readFileSync(at("chave.pem"), "utf8")).toBe(before);
  });
});
