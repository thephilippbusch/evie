#!/usr/bin/env bash
# Creates evie's two database roles in a fresh PostgreSQL. The postgres image
# runs it once, on an empty volume, from /docker-entrypoint-initdb.d/, as the
# bootstrap superuser in POSTGRES_USER; nothing else uses that superuser.
#
#   evie_backend  owns `public`, the domain schema: the backend and the domain migrations
#   evie_auth     owns `auth`, BetterAuth's schema: the BFF and the auth migrations
#
# Neither role can read the other's schema. The passwords are for local
# development only; a deployed database gets its roles from its operator.

set -euo pipefail

psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 <<SQL
CREATE ROLE evie_backend LOGIN PASSWORD 'evie_backend';
CREATE ROLE evie_auth LOGIN PASSWORD 'evie_auth';

ALTER SCHEMA public OWNER TO evie_backend;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- Drizzle's migrator runs CREATE SCHEMA IF NOT EXISTS "auth" before every
-- run, which PostgreSQL only allows with CREATE on the database. The schema
-- it creates belongs to evie_auth; evie_backend gets no grant on it.
GRANT CREATE ON DATABASE "$POSTGRES_DB" TO evie_auth;
SQL
