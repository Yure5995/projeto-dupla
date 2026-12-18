# Chaves da criptografia e backup do banco (M7-13)

Nenhuma chave entra no git, no chat, numa issue ou num print. Quem cria e guarda as chaves de produção é a
pessoa dona das contas (Yure).

## O que fica cifrado

E-mail, e-mail novo (na troca), observações do lançamento e a resposta guardada contra envio duplicado, com
AES-256-GCM. Cada valor guarda o número da chave que o fechou. A lista completa, que a troca de chave percorre, é
`ENCRYPTED_FIELDS` em `apps/api/src/common/crypto/encrypted-fields.ts`. **Campo cifrado novo (telefone, conversa
da IA) entra nela no mesmo PR.**

| Variável | Serve para | Pode trocar? |
|---|---|---|
| `DATA_ENCRYPTION_KEYS` | Chaves dos campos, `1:<chave>,2:<chave>` | Sim, com os passos abaixo |
| `DATA_ENCRYPTION_CURRENT_KEY` | Número da chave usada para gravar | Sim, junto com a de cima |
| `BLIND_INDEX_KEY` | Achar o e-mail sem abrir | **Não.** Sem ela ninguém entra na conta |

Guarde as chaves também fora do Render, num gerenciador de senhas. **Backup sem a chave não serve:** os e-mails e
as observações não abrem mais.

## Trocar a chave

Faça primeiro na homologação. A ordem importa: a API precisa conhecer a chave nova antes de gravar com ela.

1. **Tenha um backup** de antes da troca (abaixo).
2. **Crie a chave** no seu terminal e guarde no gerenciador de senhas:
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`
3. **Some a chave nova** no Render, sem tirar a antiga: `DATA_ENCRYPTION_KEYS` = `1:<antiga>,2:<nova>`. Espere a API
   subir. Nada muda ainda.
4. **Passe a gravar com ela:** `DATA_ENCRYPTION_CURRENT_KEY` = `2`. Esse valor está escrito no `render.yaml`, então
   mude lá, por PR, só no serviço certo. Mudar só no painel não basta: o Render pode voltar ao valor do arquivo.
5. **Confira e regrave o que é antigo.** Num computador de confiança, crie um arquivo **fora do repositório** com
   `DATABASE_URL` (a do `rumo_app`), `DATA_ENCRYPTION_KEYS` (as duas), `DATA_ENCRYPTION_CURRENT_KEY=2` e
   `BLIND_INDEX_KEY`. Na raiz do projeto:

   ```sh
   pnpm --filter @rumo/api... build
   node --env-file=CAMINHO_DO_ARQUIVO apps/api/dist/scripts/rotate-keys.js
   ```

   Sem opção, ele **só confere**. Veja se o banco na primeira linha é o certo e se "não abriram" é 0. Depois:

   ```sh
   node --env-file=CAMINHO_DO_ARQUIVO apps/api/dist/scripts/rotate-keys.js --gravar
   ```

   A API pode ficar no ar. Se parar no meio ou sobrar algo em chave antiga, rode de novo.
6. **Só tire a chave antiga do Render** quando ele disser "Tudo abre e tudo está na chave atual".
7. **Apague o arquivo** do passo 5 e guarde a chave antiga no gerenciador até vencer o último backup feito com ela.

Se aparecer "não abriram", não tire chave nenhuma: falta uma chave no arquivo, ou o valor foi alterado. O script
mostra só o id da linha, nunca o conteúdo, e não mexe nela.

## Backup diário

**⏳ Ainda não existe backup diário (RNF-SEG-12).** O que o Neon oferece, conferido em 2026-12-18:

| Plano | Voltar no tempo | Cópias guardadas |
|---|---|---|
| Free | até 6 horas (e até 1 GB de mudanças) | 1, manual |
| Launch (pago) | até 7 dias | agendadas |
| Scale (pago) | até 30 dias | agendadas |

Fontes: [janela de histórico](https://neon.com/docs/postgres/backup-restore/history-window) e
[backups](https://neon.com/docs/postgres/backup-restore/backups).

Falta escolher, antes de entrar gente de verdade:

- **Cópia agendada do Neon:** a mais simples; exige plano pago.
- **`pg_dump` diário num armazenamento nosso:** exige escolher o lugar e cifrar o arquivo antes de enviar. **Não
  serve como artefato do GitHub Actions:** o repositório é público.

Nos dois casos, as cópias vencem em até 30 dias (RNF-SEG-35).

## Teste de restauração

Faça uma vez antes do beta, depois a cada 3 meses e sempre que mudar o jeito do backup. Nunca restaure por cima do
banco em uso: a cópia vai para uma **branch nova** do Neon.

1. Anote a hora de início e, no banco em uso, quantas linhas há em `users`, `entries` e `movements`.
2. No Neon, crie uma branch a partir do backup ou de um momento passado. Se for um arquivo de `pg_dump`, crie uma
   branch vazia e use `pg_restore`.
3. Conte as mesmas tabelas na branch restaurada. A diferença tem que caber no que mudou desde o backup.
4. Faça o arquivo do passo 5 da troca de chave com a `DATABASE_URL` **da branch restaurada** e rode o script **sem**
   `--gravar`. Ele abre todos os campos cifrados: "não abriram" tem que ser 0. É a prova de que o backup e as chaves
   guardadas combinam.
5. Suba a API no seu computador apontando para essa branch, com `SCHEDULER_ENABLED=false` e `MAIL_TRANSPORT=console`
   para não mandar e-mail a ninguém, e entre com uma conta de teste.
6. Apague a branch restaurada e o arquivo, e anote abaixo.

| Data | Quem | Backup de quando | Tempo até voltar | Deu certo? |
|---|---|---|---|---|
| ⏳ nenhum teste feito ainda | | | | |
