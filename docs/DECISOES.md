# Decisões da dupla

Tudo que foi combinado e afeta os dois: formato de API, nomes de tabela, bibliotecas, padrões de pasta, regras de negócio.
Antes de decidir algo assim, leia aqui. Depois de decidir, **adicione uma linha no fim** (nunca apague as antigas;
se mudar de ideia, escreva uma nova linha dizendo o que substitui).

Formato: `AAAA-MM-DD · quem · decisão · por quê`

---

- 2026-12-15 · dupla · Fluxo: toda tarefa numa branch `<nome>/<tarefa>`, entra na `main` só por PR com "Squash and merge". · Evitar que um suba por cima do outro.
- 2026-12-15 · dupla · Atualizar branch com `git merge origin/main` (não rebase) e nunca usar push forçado. · Ninguém perde commit por engano.
- 2026-12-15 · yure · Código tem que rodar em Mac, Windows e Linux (regras na seção "Mac + Windows" do `CLAUDE.md`). · Um de nós usa Mac e o outro Windows, e o servidor é Linux.
