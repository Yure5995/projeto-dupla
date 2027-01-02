# Como começar (para os dois)

> **Desde 02/01/2027, Yure faz toda a programação.** Este guia foi escrito para duas pessoas e continua valendo para preparar um computador (seção 4) e para os comandos do dia a dia (seção 5). As regras atuais estão no `CLAUDE.md`.

Este kit faz o Claude de cada um seguir as mesmas regras, para vocês programarem ao mesmo tempo sem atropelar um ao outro.
Tudo fica **dentro do repositório**, então quem clonar já recebe tudo, inclusive o Claude Code na nuvem (claude.ai/code), que clona do GitHub.

| Arquivo | Para que serve |
|---|---|
| `CLAUDE.md` | A "mente central": regras que todo Claude lê ao abrir o projeto |
| `.claude/skills/dupla/` | O comando `/dupla` com o passo a passo (começar, radar, subir, conflito, revisar) |
| `.claude/hooks/proteger-main.sh` + `.claude/settings.json` | Trava: o Claude não consegue commit/push na `main` nem push forçado |
| `docs/DECISOES.md` | Registro do que vocês combinaram (API, banco, bibliotecas...) |
| `.github/pull_request_template.md` | Checklist que aparece em todo PR |
| `.github/workflows/verificacao.yml` | Conferência rápida de senha, `.env` e conflito em todo PR (os testes do app rodam no computador, com `pnpm verificar:tudo`) |
| `.gitattributes` / `.gitignore` | Evita brigas de fim de linha, protege `.env` e arquivos pessoais |

---

## 1. Quem cria o repositório (uma vez só)

No terminal, dentro desta pasta. **Esses comandos são feitos por você, não pelo Claude** — a trava impede o Claude de mexer na `main`, e este é o único push direto na `main` que vai existir.

Com o GitHub CLI (`gh`):
```bash
git init -b main
git add .
git commit -m "chore: kit de trabalho em dupla"
gh repo create NOME-DO-PROJETO --private --source=. --push
```

Sem o `gh`: crie o repositório vazio no site do GitHub e depois:
```bash
git init -b main
git add .
git commit -m "chore: kit de trabalho em dupla"
git remote add origin https://github.com/SEU-USUARIO/NOME-DO-PROJETO.git
git push -u origin main
```

## 2. Configurar o GitHub (uma vez só, no site)

1. **Convidar o amigo:** Settings → Collaborators → Add people.
2. **Merge limpo:** Settings → General → Pull Requests → deixe marcado só **Allow squash merging** e marque **Automatically delete head branches**.
3. **Proteger a `main`:** Settings → Rules → Rulesets → New branch ruleset → alvo `main` → marque
   **Require a pull request before merging**, **Block force pushes** e **Restrict deletions**.
   > No plano gratuito, essa proteção só vale para repositório **público**. Se o repositório for privado no plano grátis,
   > a proteção de verdade é a trava do Claude + a combinação de vocês. Funciona, só exige disciplina quando forem usar o terminal na mão.

## 3. O amigo entra

```bash
git clone https://github.com/SEU-USUARIO/NOME-DO-PROJETO.git
```
```bash
cd NOME-DO-PROJETO
```
```bash
git config user.name "Nome Sobrenome"
```
Abra o Claude Code nessa pasta (ou no claude.ai/code escolhendo o repositório). Na primeira vez ele pergunta se confia na pasta — aceite, é o que liga a trava.
Para testar, digite: `/dupla radar`

## 4. Primeira tarefa juntos

Façam juntos um PR preenchendo a seção **"Sobre o projeto"** do `CLAUDE.md` (stack e comandos de instalar/rodar/testar).
Sem isso, o Claude não sabe quais testes rodar antes de subir.

### Preparar o computador para o código (uma vez só, cada um)

1. Instalar o **fnm**, que cuida da versão do Node:
   - Mac: `brew install fnm`
   - Windows: `winget install Schniz.fnm`
   - Depois siga o aviso do instalador para ligar o fnm no terminal (`fnm env --use-on-cd`).
2. Na pasta do projeto: `fnm install` e `fnm use`. Ele lê o `.node-version` e instala o Node 24.
3. Ligar o pnpm (vem junto com o Node): `corepack enable`. A versão certa sai do `package.json`.
4. `pnpm install` e depois `pnpm verificar`. Se terminar sem erro, está tudo certo.
5. O `pnpm install` também liga os hooks de git (lefthook): a cada commit, a formatação e o lint dos arquivos do commit são corrigidos sozinhos, e erro de lint barra o commit. Se aparecer `pnpm: command not found` no commit, falta o passo 3.

## 5. O dia a dia

| Momento | O que digitar no Claude |
|---|---|
| Abri o projeto: o que o outro fez? | `/dupla novidades` (primeira coisa do dia) |
| Vou começar algo | `/dupla começar tela de login` |
| O que o outro está mexendo? | `/dupla radar` |
| Trazer as novidades da main | `/dupla sincronizar` (uma vez por dia, pelo menos) |
| Terminei, quero subir | `/dupla subir` |
| Deu conflito | `/dupla conflito` |
| Revisar o PR do outro | `/dupla revisar 12` |
| Meu PR entrou | `/dupla terminei` |

Combinados que fazem a maior diferença:
- **Avisem um ao outro** (WhatsApp mesmo) quando forem mexer em algo grande ou em arquivo compartilhado (banco, dependências, configs).
- **Tarefas pequenas.** PR de 1–2 dias quase nunca dá conflito; branch de uma semana sempre dá.
- **Dividam por área** quando puderem (ex.: um no front, outro no back; ou um por tela).
- **Quem aperta "merge" é gente**, depois de olhar o PR do outro.

## 6. Coisas pessoais

Cada um pode criar um `CLAUDE.local.md` na raiz com preferências só suas (ex.: "me explique mais devagar", "responda curto").
Ele está no `.gitignore`, então não interfere no do outro.

Para mudar as regras compartilhadas (`CLAUDE.md`, `.claude/`), abram um PR e os dois aprovam.
