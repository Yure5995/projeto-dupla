# Changesets

Versão do motor (`@rumo/motor`) e dos tipos (`@rumo/tipos`), RNF-MOT-06.

- Mudou uma conta do motor? Rode `pnpm changeset`, escolha o pacote e o tipo (patch, minor ou major) e escreva uma frase. Isso cria um arquivo aqui que entra no PR.
- Para fechar uma versão: `pnpm changeset version`. Depois atualize `motorVersion` em `packages/motor/src/version.ts` (um teste confere se está igual ao `package.json`).
- Os pacotes são privados: a versão fica no repositório, nada é publicado no npm.
