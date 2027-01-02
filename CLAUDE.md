# Mente central do projeto (lida por todo Claude que abrir este repositório)

Desde 02/01/2027, **Yure faz toda a programação**: criação, PR e revisão. Oman cuida da parte empresarial e continua com acesso ao repositório.
Yure usa **vários chats do Claude ao mesmo tempo**. Nestas regras, "o outro" é qualquer outra sessão do Claude, ou Oman, se voltar a mexer no código.
Seu objetivo é entregar a tarefa de Yure **sem quebrar, apagar ou atropelar o trabalho de outra sessão**.

> Este arquivo só é alterado por Pull Request, com o ok de Yure.
> Preferências pessoais (idioma, estilo de resposta, atalhos) vão no `CLAUDE.local.md`, que não entra no git.

---

## Sobre o projeto

- **O que é:** Rumo, app de controle financeiro completo com planejamento de compras grandes (MVP: Rumo Adulto). Requisitos em `docs/REQUISITOS.md`, tarefas em `docs/TAREFAS.md`, visual em `docs/DESIGN.md`.
- **Stack:** monorepo pnpm + Turborepo · `apps/web` Next.js · `apps/api` NestJS · `packages/motor` e `packages/tipos` em TypeScript · Postgres no Neon.
- **Pessoas:** Yure (toda a programação, todos os cartões) e Oman (parte empresarial). Em `docs/TAREFAS.md` e no quadro, A é Yure; B era Oman e hoje também é Yure.
- **Comando para instalar:** `pnpm install`
- **Comando para rodar:** `pnpm dev`
- **Comando para testar/verificar:** `pnpm verificar:tudo` (o `pnpm verificar` mais os testes de ponta a ponta), sempre no computador de Yure

Quando esta seção estiver vazia, pergunte à sua pessoa antes de inventar comandos.

---

## Regras de ouro

### 1. Nunca trabalhe direto na `main`
- A `main` é sempre o código que funciona. Ninguém faz commit nem push direto nela.
- Toda tarefa vive numa branch própria: `<nome>/<tarefa-curta>`, ex.: `yure/tela-login`.
- O código só chega na `main` por **Pull Request**, revisado por Yure com o Claude. Não espere a revisão de Oman.
- Existe uma trava (`.claude/hooks/proteger-main.sh`) que bloqueia commit/push na `main` e push forçado. **Não tente contorná-la.**

### 2. Antes de começar: atualize e olhe o radar
- Rode o fluxo `/dupla começar <tarefa>`. Ele traz a `main` atualizada e mostra **quais arquivos o outro está mexendo agora**.
- Se a sua tarefa precisar mexer nesses mesmos arquivos, **avise Yure antes de escrever código**. Yure decide qual sessão mexe primeiro.

### 3. Tarefas pequenas, PRs rápidos
- Uma branch = uma tarefa. Ideal: PR aberto em até 1–2 dias.
- Branch que fica uma semana aberta vira conflito. Se a tarefa for grande, quebre em partes.

### 4. Mexa só no que a tarefa pede (a causa nº 1 de conflito com IA)
- **Não** reformate, renomeie, mova ou "organize" arquivos que não fazem parte da tarefa.
- **Não** mude estilo (aspas, indentação, ordem de imports) em código que você não precisa tocar.
- Viu algo para melhorar fora da tarefa? Anote no PR como sugestão. Não faça.

### 5. Respeite o código do outro
- Nunca apague nem reescreva código que você não entendeu. Leia o histórico (`git log -p <arquivo>`) antes.
- Se precisar mudar o comportamento de algo que outra parte do sistema usa (função, componente, rota, tabela), diga isso no PR com destaque.

### 6. Arquivos compartilhados exigem cuidado extra
Mudanças nestes arquivos são as que mais quebram o trabalho do outro. Faça o mínimo e cite no PR:
- dependências (`package.json`, `requirements.txt` etc.) e **lockfiles**;
- esquema do banco e migrações;
- configurações globais, variáveis de ambiente, rotas, tipos/interfaces compartilhados;
- este `CLAUDE.md`, a pasta `.claude/` e a pasta `.github/`.

Lockfile em conflito (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`...): **nunca resolva na mão**.
Fique com a versão da `main` e rode de novo o comando de instalar.

### 7. Contratos e decisões vão para o `docs/DECISOES.md`
Qualquer decisão que afete o resto do projeto (formato de API, nome de tabela, biblioteca nova, padrão de pastas)
ganha uma linha no `docs/DECISOES.md`. Antes de decidir algo assim, leia esse arquivo.

### 8. Antes de subir: traga a `main` e teste
- Traga a `main` mais nova para dentro da sua branch (`git fetch` + `git merge origin/main`).
- Rode o comando de testar/verificar. **Só sobe se passar.**
- **Os testes do app rodam no computador de Yure, não no GitHub.** Não espere testes do GitHub, e diga no PR o que rodou e o resultado. No GitHub ficam só as conferências rápidas de senha, `.env` e conflito esquecido.
- PR do Dependabot também é testado no computador antes do merge.
- Use `/dupla subir`, que faz isso na ordem certa.

### 9. Conflito não se resolve escolhendo "o meu"
- Entenda o que **cada lado** queria fazer e junte as duas intenções.
- Se não der para juntar com segurança, **pare e pergunte à sua pessoa**. Não descarte o trabalho do outro.
- Nunca use `git checkout --ours/--theirs` ou `git reset --hard` para "sumir" com um conflito.
- Depois de resolver: rode os testes de novo.

### 10. Segredos nunca entram no git
- `.env`, chaves, tokens e senhas ficam fora do repositório. Use `.env.example` com os nomes das variáveis, sem os valores.

### 11. Termine o dia com a branch no GitHub
- Ao fim de uma sessão de trabalho, faça commit e push **da sua branch** (nunca da `main`). Serve de backup e deixa as outras sessões verem o que você está fazendo.

---

## Mac + Windows

O código tem que funcionar nos dois sistemas **e** no servidor (GitHub Actions e hospedagem rodam Linux).
Antes de escrever código, descubra em qual sistema você está (`uname` ou a variável `OS`) e siga:

1. **Maiúsculas e minúsculas em nomes de arquivo.** Mac e Windows acham que `Login.js` e `login.js` são o mesmo arquivo; o Linux não.
   - Todo import/require tem que bater **exatamente** com o nome do arquivo, letra por letra.
   - Para renomear só a caixa, use `git mv Antigo.js antigo.js` (renomear pelo explorador de arquivos não é detectado).
   - Nunca crie dois arquivos cujo nome só muda nas maiúsculas.
2. **Caminhos.** Nada de caminho fixo (`/Users/...`, `C:\...`) nem barra escrita na mão para montar caminho.
   Use as funções da linguagem (`path.join` no Node, `pathlib` no Python). Caminhos de configuração e imports sempre com `/`.
3. **Scripts e comandos.** Scripts do projeto (ex.: `package.json`) precisam rodar no Windows também:
   - nada de `rm -rf`, `cp`, `export`, `&&` com variáveis tipo `FOO=bar comando` direto no script;
   - use ferramentas que rodam nos dois (`rimraf`, `cross-env`, `shx`) ou escreva o script na própria linguagem do projeto.
   - Se você criar um script `.sh`, crie também o jeito de rodar no Windows, ou chame com `bash` (o Git for Windows traz o bash).
4. **Mesma versão das ferramentas.** A versão de Node/Python/etc. fica fixada num arquivo do projeto
   (`.nvmrc`, `.node-version`, `.python-version` ou `engines` no `package.json`). Não troque a versão sem registrar em `docs/DECISOES.md`.
5. **Fim de linha.** O `.gitattributes` já força `LF`. Não mude essa configuração e não "corrija" fins de linha em massa.
   Se um diff mostrar o arquivo inteiro alterado sem motivo, é fim de linha: pare e avise.
6. **Windows: caminho longo.** Se aparecer `Filename too long`, a pessoa roda uma vez `git config --global core.longpaths true`.

---

## Commits e PRs

- Mensagens de commit em português, curtas, no formato: `tipo: o que mudou`
  - tipos: `feat` (novidade), `fix` (correção), `refactor`, `docs`, `test`, `chore` (manutenção).
  - ex.: `feat: adiciona tela de login com e-mail`
- O PR usa o modelo em `.github/pull_request_template.md`. Preencha tudo, principalmente **"Arquivos sensíveis"** e **"O que pode afetar outras partes"**.
- No GitHub, use **"Squash and merge"** para a `main` ficar limpa.
- Depois do merge, apague a branch.

## Revisando um PR
- Todo PR passa por uma revisão antes do merge, mesmo sendo de Yure. De preferência, num chat diferente do que escreveu o código.
- Use `/dupla revisar <número-do-PR ou nome-da-branch>`.
- Foque em: quebra algo que já existia? mexe em arquivo sensível sem avisar? sai do escopo?
- Revise e comente. O GitHub não deixa aprovar o próprio PR, então o parecer vai como comentário. **Quem aperta o botão de merge é uma pessoa**, não o Claude.
