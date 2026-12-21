#!/usr/bin/env bash
# Copia o banco e já fecha o arquivo, sem gravar a cópia aberta no disco (RNF-SEG-12).
# Roda no GitHub Actions (Linux com Docker): .github/workflows/backup.yml.
# Uso: BACKUP_DATABASE_URL=... BACKUP_PUBLIC_KEY=... bash apps/api/scripts/backup-dump.sh <saida>
set -euo pipefail
saida="${1:?diga o arquivo de saída}"
: "${BACKUP_DATABASE_URL:?falta BACKUP_DATABASE_URL}"
: "${BACKUP_PUBLIC_KEY:?falta BACKUP_PUBLIC_KEY}"
aqui="$(cd "$(dirname "$0")" && pwd)"

# A versão do pg_dump precisa ser igual ou maior que a do banco.
if ! docker run --rm --network host -e BACKUP_DATABASE_URL postgres:18 \
  sh -c 'exec pg_dump --format=custom --no-owner --no-privileges --dbname="$BACKUP_DATABASE_URL"' |
  node "$aqui/backup-file.mts" fechar "$saida"; then
  rm -f "$saida"
  echo "A cópia do banco falhou." >&2
  exit 1
fi
