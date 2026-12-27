#!/bin/sh
# Safe to run again on an existing database: pnpm db:roles
set -eu

: "${DB_IMPORTER_PASSWORD:?DB_IMPORTER_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v importer_password="$DB_IMPORTER_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE benefitiq_importer'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'benefitiq_importer') \gexec
ALTER ROLE benefitiq_importer LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
  PASSWORD :'importer_password';
GRANT CONNECT ON DATABASE :"db" TO benefitiq_importer;

CREATE SCHEMA IF NOT EXISTS plan AUTHORIZATION benefitiq_owner;
GRANT USAGE ON SCHEMA plan TO benefitiq_app, benefitiq_importer;
SQL
