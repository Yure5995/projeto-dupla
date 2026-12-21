-- Papel de banco que a API usa (RNF-SEG-15): lê e escreve dados, não muda a estrutura.
-- Rodar como dono do banco, depois de `pnpm db:deploy`. Pode rodar de novo sem problema.
-- A senha NUNCA vai para o git. Depois de rodar, defina no console do Neon ou com:
--   ALTER ROLE rumo_app PASSWORD '<gerada no cofre>';
-- e use esse usuário em DATABASE_URL. O dono fica só em MIGRATION_DATABASE_URL.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rumo_app') THEN
    CREATE ROLE rumo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO rumo_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rumo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rumo_app;

-- Tabelas criadas pelas próximas migrações já nascem com as mesmas permissões.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rumo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO rumo_app;

-- O histórico de migrações é só do dono.
REVOKE ALL ON TABLE _prisma_migrations FROM rumo_app;

-- Quem é admin só muda pelo script, com o dono do banco (M7-02): a API não cria admin, não devolve um papel
-- retirado e não passa o papel para outra conta. Ela só grava o que o segundo fator precisa.
REVOKE INSERT, UPDATE, DELETE ON TABLE admins FROM rumo_app;
GRANT UPDATE (
  totp_secret_ciphertext, totp_confirmed_at, totp_last_step,
  setup_code_hash, setup_expires_at, failed_attempts, locked_until
) ON TABLE admins TO rumo_app;

-- Log de auditoria (M7-03, RNF-SEG-38): a API só acrescenta e, depois de 6 meses, apaga. O gatilho
-- da migração também recusa a alteração; este REVOKE é a segunda trava.
REVOKE UPDATE ON TABLE security_events FROM rumo_app;
