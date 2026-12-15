#!/usr/bin/env bash
# Trava da dupla: roda antes de todo comando de terminal que o Claude executa.
# Bloqueia: commit na main, push para a main, push forçado e apagar a main.
# Para liberar algo de propósito, a PESSOA roda o comando no próprio terminal (a trava só vale para o Claude).

entrada="$(cat)"

# Pega o comando que o Claude quer rodar (usa python3 se tiver; senão, analisa o texto inteiro).
cmd=""
if command -v python3 >/dev/null 2>&1; then
  cmd="$(printf '%s' "$entrada" | python3 -c 'import json,sys
try:
    print(json.load(sys.stdin).get("tool_input", {}).get("command", ""))
except Exception:
    pass' 2>/dev/null)"
fi
[ -z "$cmd" ] && cmd="$entrada"

# Só interessa comando de git.
printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])git[[:space:]]' || exit 0

pasta="${CLAUDE_PROJECT_DIR:-.}"
branch="$(git -C "$pasta" branch --show-current 2>/dev/null)"

bloquear() {
  echo "🚫 Trava da dupla: $1" >&2
  echo "Regra do CLAUDE.md: trabalhe numa branch <nome>/<tarefa> e suba por Pull Request (use /dupla subir)." >&2
  exit 2
}

principal='(main|master)'
cria_branch='(checkout|switch)[[:space:]]+(-b|-c|--create)'

if printf '%s' "$cmd" | grep -Eq 'git[[:space:]]+([^;&|]*[[:space:]])?push'; then
  # push forçado (inclui --force-with-lease, -f e +refspec)
  printf '%s' "$cmd" | grep -Eq 'push[^;&|]*([[:space:]]--force|[[:space:]]-[[:alnum:]]*f[[:alnum:]]*([[:space:]]|$)|[[:space:]]\+[^[:space:]]+)' \
    && bloquear "push forçado não é permitido (pode apagar o trabalho do outro)."
  # apagar a main no GitHub
  printf '%s' "$cmd" | grep -Eq "push[^;&|]*(--delete|[[:space:]]-d)[^;&|]*[[:space:]]$principal([[:space:]]|\$)" \
    && bloquear "apagar a branch principal não é permitido."
  printf '%s' "$cmd" | grep -Eq "push[^;&|]*[[:space:]]:(refs/heads/)?$principal([[:space:]]|\$)" \
    && bloquear "apagar a branch principal não é permitido."
  # push com destino main (git push origin main, HEAD:main, minha-branch:main...)
  printf '%s' "$cmd" | grep -Eq "push[^;&|]*[[:space:]]([^[:space:]]*:)?(refs/heads/)?$principal([[:space:];&|]|\$)" \
    && bloquear "push direto para a main não é permitido."
  # push simples estando na main
  if printf '%s' "$branch" | grep -Eqx "$principal"; then
    printf '%s' "$cmd" | grep -Eq "$cria_branch" \
      || bloquear "você está na branch '$branch'. Crie uma branch da tarefa antes de subir."
  fi
fi

# commit estando na main (a não ser que o mesmo comando crie uma branch antes)
if printf '%s' "$cmd" | grep -Eq 'git[[:space:]]+([^;&|]*[[:space:]])?commit'; then
  if printf '%s' "$branch" | grep -Eqx "$principal"; then
    printf '%s' "$cmd" | grep -Eq "$cria_branch" \
      || bloquear "commit direto na '$branch' não é permitido. Rode: git switch -c <nome>/<tarefa> (suas alterações vão junto)."
  fi
fi

exit 0
