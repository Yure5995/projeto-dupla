import {
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Fecha e abre o arquivo do backup (RNF-SEG-12). Passo a passo: docs/CHAVES-E-BACKUP.md.
//   node apps/api/scripts/backup-file.mts criar-chave <chave-privada.pem>
//   node apps/api/scripts/backup-file.mts fechar <saida>              lê da entrada padrão, usa BACKUP_PUBLIC_KEY
//   node apps/api/scripts/backup-file.mts abrir <chave-privada.pem> <entrada> <saida>
//
// A rotina diária só tem a chave pública: quem invadir o GitHub ou o armazenamento não abre as cópias.
// Formato: "RUMOBKP1" · 2 bytes com o tamanho da chave · chave AES fechada com RSA-OAEP · IV · conteúdo em
// AES-256-GCM · tag. Só usa o Node, para rodar sem instalar o projeto.

const MAGIC = Buffer.from("RUMOBKP1");
const IV_BYTES = 12;
const TAG_BYTES = 16;
const oaep = { oaepHash: "sha256" };

async function createKey(privatePath: string): Promise<void> {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  // "wx": nunca passa por cima de uma chave que já existe.
  await writeFile(privatePath, privateKey, { flag: "wx", mode: 0o600 });
  process.stdout.write(publicKey);
}

async function seal(publicKey: string, input: Readable, outputPath: string): Promise<void> {
  const key = randomBytes(32);
  const iv = randomBytes(IV_BYTES);
  const wrapped = publicEncrypt({ key: publicKey, ...oaep }, key);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(wrapped.length);
  const header = Buffer.concat([MAGIC, size, wrapped, iv]);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(header);

  let bytes = 0;
  try {
    await pipeline(
      input,
      async function* (source) {
        yield header;
        for await (const chunk of source as AsyncIterable<Buffer>) {
          bytes += chunk.length;
          yield cipher.update(chunk);
        }
        // Vazio quer dizer que a cópia falhou antes: não pode virar um backup "bom".
        if (bytes === 0) throw new Error("Nada para guardar: a cópia do banco veio vazia.");
        yield cipher.final();
        yield cipher.getAuthTag();
      },
      createWriteStream(outputPath, { mode: 0o600 }),
    );
  } catch (error) {
    await rm(outputPath, { force: true });
    throw error;
  }
}

async function unseal(privatePath: string, inputPath: string, outputPath: string): Promise<void> {
  const privateKey = await readFile(privatePath, "utf8");
  const file = await open(inputPath, "r");
  let header: Buffer, wrapped: Buffer, tag: Buffer, end: number;
  try {
    const { size } = await file.stat();
    const read = async (length: number, position: number) => {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, position);
      if (bytesRead !== length) throw new Error("Arquivo incompleto.");
      return buffer;
    };
    const start = await read(MAGIC.length + 2, 0);
    if (!start.subarray(0, MAGIC.length).equals(MAGIC))
      throw new Error("Este arquivo não é um backup do Rumo.");
    const wrappedBytes = start.readUInt16BE(MAGIC.length);
    header = await read(start.length + wrappedBytes + IV_BYTES, 0);
    wrapped = header.subarray(start.length, start.length + wrappedBytes);
    end = size - TAG_BYTES;
    if (end <= header.length) throw new Error("Arquivo incompleto.");
    tag = await read(TAG_BYTES, end);
  } finally {
    await file.close();
  }

  let key: Buffer;
  try {
    key = privateDecrypt({ key: privateKey, ...oaep }, wrapped);
  } catch {
    throw new Error("Esta chave não abre este backup.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, header.subarray(-IV_BYTES), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(header);
  decipher.setAuthTag(tag);

  // Só ganha o nome final depois de conferida a tag: arquivo alterado ou cortado não chega a ser usado.
  const partial = `${outputPath}.parcial`;
  try {
    await pipeline(
      createReadStream(inputPath, { start: header.length, end: end - 1 }),
      decipher,
      createWriteStream(partial, { mode: 0o600 }),
    );
    await rename(partial, outputPath);
  } catch {
    await rm(partial, { force: true });
    throw new Error("O backup foi alterado ou está incompleto.");
  }
}

async function main([command, ...args]: string[]): Promise<void> {
  if (command === "criar-chave" && args.length === 1) return createKey(args[0]!);
  if (command === "fechar" && args.length === 1) {
    const publicKey = process.env.BACKUP_PUBLIC_KEY;
    if (!publicKey) throw new Error("Falta BACKUP_PUBLIC_KEY.");
    return seal(publicKey, process.stdin, args[0]!);
  }
  if (command === "abrir" && args.length === 3) return unseal(args[0]!, args[1]!, args[2]!);
  throw new Error("Use: criar-chave <chave> | fechar <saida> | abrir <chave> <entrada> <saida>");
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Erro desconhecido"}\n`);
  process.exitCode = 1;
});
