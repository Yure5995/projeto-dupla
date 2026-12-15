---
name: dupla
description: Fluxo de trabalho em dupla neste repositório (duas pessoas, cada uma com seu Claude). Use ao começar uma tarefa, ver o que o outro está mexendo, sincronizar com a main, subir/abrir PR, resolver conflito ou revisar o PR do outro. Comandos - começar <tarefa>, radar, sincronizar, subir, conflito, revisar <PR>, terminei.
---

# /dupla — trabalhar em dupla sem atropelar o outro

Pedido recebido: `$ARGUMENTS`

Siga sempre as regras do `CLAUDE.md` da raiz. Este skill é o passo a passo delas.
Fale com a sua pessoa em português simples, explicando o que vai fazer antes de cada passo que muda algo.

## Passo 0 — sempre, antes de qualquer comando

1. Descubra o nome curto da pessoa para as branches:
   `git config user.name` → primeira palavra, minúscula, sem acento (ex.: "Yure Fernandes" → `yure`).
2. Descubra a branch atual: `git branch --show-current`.
3. Rode `git fetch --prune origin` para enxergar o estado real do GitHub.
4. Se não houver remoto `origin`, avise que o repositório ainda não está no GitHub e indique o `COMO-COMECAR.md`.

Escolha o comando pelo pedido. Sem pedido claro, rode **radar** e pergunte o que a pessoa quer fazer.

---

## começar `<tarefa>`

1. Verifique se há alterações não salvas (`git status --porcelain`).
   - Se houver e a branch atual for de outra tarefa: pergunte se deve fazer commit nela antes. **Não descarte nada.**
2. `git switch main` e `git pull --ff-only origin main`.
3. Crie a branch: `git switch -c <nome>/<tarefa-em-kebab-case>` (ex.: `yure/tela-login`).
4. Rode o **radar** (abaixo) e mostre o que o outro está fazendo.
5. Pergunte (ou deduza da tarefa) quais arquivos/pastas a tarefa vai tocar. Se cruzar com os arquivos do radar,
   **pare e avise**: "O <outro> está mexendo em `X`. Combinem antes; posso seguir só na parte que não cruza."
6. Publique a branch logo, para o outro ver que você começou:
   `git push -u origin <branch>`.
7. Se o `gh` estiver instalado e logado (`gh auth status`), ofereça abrir um PR em rascunho depois do primeiro commit:
   `gh pr create --draft --fill --base main` — assim a tarefa aparece no GitHub desde o início.

## radar

Mostra o que está em andamento nas outras branches do GitHub e se cruza com o seu trabalho.

1. Liste as branches remotas, menos `origin/main`, `origin/HEAD` e a sua atual:
   `git for-each-ref --sort=-committerdate --format='%(refname:short)|%(committerdate:relative)|%(authorname)' refs/remotes/origin`
2. Para cada uma, pegue os arquivos que ela mudou em relação à main:
   `git diff --name-only origin/main...<branch-remota>`
3. Pegue os seus arquivos alterados: `git diff --name-only origin/main...HEAD` **mais** `git status --porcelain`.
4. Mostre uma tabelinha: branch · autor · última atividade · arquivos.
   Marque com ⚠️ todo arquivo que aparece nos dois lados, e com 🔒 arquivos sensíveis
   (dependências, lockfiles, migrações/esquema, configs, `CLAUDE.md`, `.claude/`, `.github/`).
5. Diga também quantos commits a `main` andou desde que sua branch saiu:
   `git rev-list --count HEAD..origin/main`. Se for > 0, sugira **sincronizar**.
6. Branch sem atividade há mais de 7 dias: aponte como "parada" (só o dono decide se apaga).

## sincronizar

Traz a `main` nova para dentro da sua branch. Faça isso pelo menos uma vez por dia.

1. Faça commit do que estiver pendente (proponha uma mensagem no formato `tipo: o que mudou`).
2. `git fetch origin` e `git merge origin/main` (use **merge**, não rebase — assim nunca é preciso push forçado).
3. Deu conflito? Vá para **conflito**.
4. Rode o comando de testar/verificar do `CLAUDE.md`. Se falhar por causa do que veio da main, conte isso à pessoa antes de mexer.

## subir

Prepara a tarefa para entrar na main.

1. Confirme que não está na `main`. Se estiver, crie a branch certa antes (`git switch -c <nome>/<tarefa>`) — as alterações vão junto.
2. Revise o próprio diff: `git diff origin/main...HEAD` + alterações pendentes.
   - Desfaça mudanças fora do escopo (reformatação, arquivos que a tarefa não precisava tocar) — mostre à pessoa antes.
   - Procure segredos (`.env`, chaves, tokens). Nada disso pode subir.
3. Faça commit do que falta.
4. **sincronizar** (passos 2–4 acima).
5. Rode o comando de testar/verificar. **Se falhar, não suba.** Explique o erro e corrija primeiro.
6. `git push -u origin <branch>` (nunca `--force`).
7. Abra o PR para a `main`:
   - com `gh`: `gh pr create --base main --title "<tipo: o que mudou>" --body-file <arquivo>` preenchendo o modelo de
     `.github/pull_request_template.md` (se já existir PR em rascunho: `gh pr ready`);
   - sem `gh`: mostre o link `https://github.com/<dono>/<repo>/compare/main...<branch>` e o texto do PR pronto para colar.
8. Lembre a pessoa: **o outro revisa e uma pessoa faz o merge** ("Squash and merge"). Depois, use **terminei**.

## conflito

Regra: **nunca descartar o trabalho do outro**.

1. Liste os arquivos em conflito: `git diff --name-only --diff-filter=U`.
2. Para cada arquivo:
   - Lockfile (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `poetry.lock`...): fique com a versão da main
     (`git checkout origin/main -- <arquivo>`) e rode o comando de instalar para regenerar. Esta é a **única** exceção à regra de não escolher um lado.
   - Código: leia os dois lados e o histórico (`git log --oneline -5 origin/main -- <arquivo>`) para entender a intenção de cada um.
     Escreva uma versão que faça **as duas coisas**. Explique à pessoa, em uma frase por arquivo, como juntou.
   - Se as intenções forem contraditórias (ex.: os dois mudaram a mesma regra de negócio de jeitos diferentes):
     **pare**, mostre os dois lados e pergunte. Sugira à pessoa falar com o outro.
3. Confirme que não sobrou marcador: `git grep -nE '^(<<<<<<<|=======|>>>>>>>)( |$)'` não pode encontrar nada.
4. `git add` nos arquivos resolvidos e `git commit` (a mensagem padrão do merge serve).
5. Rode os testes. Se a resolução envolveu uma decisão, registre no `docs/DECISOES.md`.

## revisar `<PR ou branch>`

Revisão do trabalho do outro, sem mexer na branch dele.

1. Pegue o diff: `gh pr diff <número>` ou `git diff origin/main...origin/<branch>`.
2. Verifique, nesta ordem:
   - quebra algo que já existia ou que a **sua** branch usa?
   - mexe em arquivo sensível 🔒 sem explicar no PR?
   - sai do escopo (reformatação, arquivos que não tinham a ver)?
   - segredos, `console.log`/prints esquecidos, testes faltando?
   - contradiz algo do `docs/DECISOES.md`?
3. Entregue uma lista curta: 🔴 precisa mudar · 🟡 sugestão · 🟢 ok.
4. Com `gh`, ofereça postar como comentário (`gh pr review <n> --comment --body-file <arquivo>`) — **só depois que a pessoa aprovar o texto**.
   Nunca aprove nem faça merge pelo outro.

## terminei

Depois que o PR foi aceito no GitHub.

1. Confirme que foi mergeado: `gh pr view <branch> --json state` deve dizer `MERGED`. Sem `gh`, pergunte à pessoa.
2. `git switch main` e `git pull --ff-only origin main`.
3. Só com o merge confirmado: apague a branch local (`git branch -D <branch>`) e a remota, se ainda existir (`git push origin --delete <branch>`).
4. Rode o **radar** para ver o estado atual e pergunte qual é a próxima tarefa.
