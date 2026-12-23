# Chaves da criptografia e backup do banco (M7-13)

Nenhuma chave entra no git, no chat, numa issue ou num print. Quem cria e guarda as chaves de produção é a
pessoa dona das contas (Yure).

## O que fica cifrado

E-mail, e-mail novo (na troca), observações do lançamento, o segredo do segundo fator do painel e a resposta guardada contra envio duplicado, com
AES-256-GCM. Cada valor guarda o número da chave que o fechou. A lista completa, que a troca de chave percorre, é
`ENCRYPTED_FIELDS` em `apps/api/src/common/crypto/encrypted-fields.ts`. **Campo cifrado novo (telefone, conversa
da IA) entra nela no mesmo PR.**

| Variável | Serve para | Pode trocar? |
|---|---|---|
| `DATA_ENCRYPTION_KEYS` | Chaves dos campos, `1:<chave>,2:<chave>` | Sim, com os passos abaixo |
| `DATA_ENCRYPTION_CURRENT_KEY` | Número da chave usada para gravar | Sim, junto com a de cima |
| `BLIND_INDEX_KEY` | Achar o e-mail sem abrir e manter uma conta por CPF | **Não.** Sem ela ninguém entra na conta |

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

**⏳ Pronto, mas desligado** até alguém fazer os passos abaixo (RNF-SEG-12). Decisão de 2026-12-18 (Yure): cópia num
armazenamento nosso, e não o backup agendado do Neon, que exige plano pago. O plano grátis do Neon só volta
[até 6 horas](https://neon.com/docs/postgres/backup-restore/history-window).

Todo dia, perto das 3h17 de São Paulo, `.github/workflows/backup.yml` copia o banco, cifra e envia. O GitHub só tem
a chave **pública**, que fecha e não abre: quem invadir o GitHub ou o armazenamento não lê as cópias. O arquivo
aberto nunca é gravado no disco do GitHub nem vira artefato, porque o repositório é público.

### Ligar (uma vez, quem tem as contas)

1. **Armazenamento:** escolha um serviço compatível com S3 e crie um bucket **privado**, só para isto, com:
   - regra de ciclo de vida que **apaga os arquivos com 30 dias** (RNF-SEG-35);
   - uma chave de acesso que só enxerga esse bucket, de preferência só para gravar.

   Fornecedor novo pede linha no `docs/MAPA-DE-DADOS.md` (seção 4), com a região.
2. **Chave do backup:** no seu computador, na raiz do projeto, com um caminho **fora do repositório**:

   ```sh
   node apps/api/scripts/backup-file.mts criar-chave CAMINHO/rumo-backup-privada.pem
   ```

   O que aparece na tela é a chave pública (passo 4). Guarde o arquivo no gerenciador de senhas, em dois lugares, e
   apague do computador. **Sem a chave privada, nenhum backup abre.**
3. **Papel só de leitura:** no Neon, no banco de produção e como dono, rode `apps/api/prisma/sql/backup-role.sql` e
   defina a senha de `rumo_backup`.
4. **GitHub**, em Settings → Environments, crie o ambiente `backup` e libere só a branch `main`. Nele, ponha:

   | Tipo | Nome | Valor |
   |---|---|---|
   | Secret | `BACKUP_DATABASE_URL` | Conexão **direta** (sem `-pooler`) do `rumo_backup` |
   | Secret | `BACKUP_S3_ACCESS_KEY_ID` | Do armazenamento |
   | Secret | `BACKUP_S3_SECRET_ACCESS_KEY` | Do armazenamento |
   | Variable | `BACKUP_PUBLIC_KEY` | A chave pública inteira, com as linhas BEGIN e END |
   | Variable | `BACKUP_S3_ENDPOINT` | Endereço S3 do serviço, com `https://` |
   | Variable | `BACKUP_S3_BUCKET` | Nome do bucket |
   | Variable | `BACKUP_S3_REGION` | Região que o serviço pedir |

5. Por último, em Settings → Secrets and variables → Actions → Variables, crie `BACKUP_ENABLED` = `true`. Ela fica no
   **repositório**, não no ambiente.
6. Em Actions → **Backup do banco** → **Run workflow**, rode uma vez e veja se o arquivo chegou ao bucket. Depois faça
   o teste de restauração.

### No dia a dia

- Se uma cópia falhar, o GitHub avisa por e-mail. Confira nas configurações de notificação se o aviso está ligado.
- O GitHub **desliga rotinas agendadas de repositório público parado há 60 dias**. Uma vez por mês, veja se o arquivo
  de ontem está no bucket.
- Cada PR que mexe nestes arquivos faz um ensaio completo com dados fictícios: copia, cifra, abre, restaura e confere.

## Teste de restauração

Faça uma vez antes do beta, depois a cada 3 meses e sempre que mudar o jeito do backup. Nunca restaure por cima do
banco em uso: a cópia vai para uma **branch nova** do Neon.

1. Anote a hora de início e, no banco em uso, quantas linhas há em `users`, `entries` e `movements`.
2. Baixe o arquivo mais novo do bucket e abra com a chave privada, tudo fora do repositório:

   ```sh
   node apps/api/scripts/backup-file.mts abrir CAMINHO/rumo-backup-privada.pem CAMINHO/copia.rumobkp CAMINHO/banco.dump
   ```

   No Neon, crie uma branch e nela um banco vazio, `restaurado`. Com as ferramentas do Postgres 18 instaladas:

   ```sh
   pg_restore --no-owner --no-privileges --exit-on-error --clean --if-exists --dbname="CONEXAO_DO_DONO_NO_RESTAURADO" CAMINHO/banco.dump
   ```

   Depois rode `apps/api/prisma/sql/app-role.sql` nele, porque as permissões não vão na cópia.
3. Conte as mesmas tabelas no banco restaurado. A diferença tem que caber no que mudou desde o backup.
4. Faça o arquivo do passo 5 da troca de chave com a `DATABASE_URL` **do banco restaurado** e rode o script **sem**
   `--gravar`. Ele abre todos os campos cifrados: "não abriram" tem que ser 0. É a prova de que o backup e as chaves
   guardadas combinam.
5. Suba a API no seu computador apontando para esse banco, com `SCHEDULER_ENABLED=false` e `MAIL_TRANSPORT=console`
   para não mandar e-mail a ninguém, e entre com uma conta de teste.
6. Apague a branch, a cópia aberta, a chave privada baixada e o arquivo de variáveis, e anote abaixo.

| Data | Quem | Backup de quando | Tempo até voltar | Deu certo? |
|---|---|---|---|---|
| ⏳ nenhum teste feito ainda | | | | |
