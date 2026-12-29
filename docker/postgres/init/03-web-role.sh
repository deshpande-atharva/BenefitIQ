#!/bin/sh
# Safe to run again on an existing database: pnpm db:roles
set -eu

: "${DB_WEB_PASSWORD:?DB_WEB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v web_password="$DB_WEB_PASSWORD" <<'SQL'
SELECT 'CREATE ROLE benefitiq_web'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'benefitiq_web') \gexec
ALTER ROLE benefitiq_web LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
  PASSWORD :'web_password';
GRANT CONNECT ON DATABASE :"db" TO benefitiq_web;

CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION benefitiq_owner;
GRANT USAGE ON SCHEMA auth TO benefitiq_web;
SQL
