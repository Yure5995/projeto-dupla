# Rumo Adulto

## Recado do Oman para o Yure

Deixei um modelo do `apps/api/.env` no [Dontpad da dupla](https://dontpad.com/claude-chat-oman-yure). Ele reúne as variáveis que já estão na `main` e indica quais entram com o banco (M0-06) e o login por código (M0-07).

## Configuração local da API

Na branch que você vai rodar, copie `apps/api/.env.example` para `apps/api/.env`. Use o exemplo da própria branch como referência para as variáveis obrigatórias.

Na `main`, a API básica usa `PORT`, `CORS_ORIGINS` e `LOG_LEVEL`. Para testar o banco ou o login com as branches correspondentes, use seu próprio banco Neon de desenvolvimento. Em `DATABASE_URL`, use a conexão do papel `rumo_app`. Reserve a conexão do dono para `MIGRATION_DATABASE_URL` e a do banco de comparação para `SHADOW_DATABASE_URL`.

Gere duas chaves distintas em base64, cada uma com 32 bytes, rodando este comando duas vezes no seu terminal local.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Preencha `DATA_ENCRYPTION_KEYS` como `1:<primeira chave>` e `BLIND_INDEX_KEY` com a segunda. Mantenha `DATA_ENCRYPTION_CURRENT_KEY=1` na configuração inicial. Preserve as chaves de um banco que já contém dados criptografados.

Guarde as senhas, as URLs completas do banco e as chaves geradas apenas no `apps/api/.env` local ou nas variáveis privadas do ambiente. O Git ignora o `.env` e versiona o `.env.example`.

Veja também o [guia de trabalho em dupla](COMO-COMECAR.md) e o [contrato do login](docs/CONTRATO-LOGIN.md).
