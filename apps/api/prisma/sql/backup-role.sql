-- Papel de banco da cópia diária (RNF-SEG-12): só lê. Rodar como dono do banco, depois de `pnpm db:deploy`.
-- Pode rodar de novo sem problema. A senha NUNCA vai para o git. Depois de rodar, defina com:
--   ALTER ROLE rumo_backup PASSWORD '<gerada no cofre>';

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rumo_backup') THEN
    CREATE ROLE rumo_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO rumo_backup;
-- Inclui o histórico de migrações: o banco restaurado precisa saber em que versão está.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO rumo_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO rumo_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO rumo_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO rumo_backup;
