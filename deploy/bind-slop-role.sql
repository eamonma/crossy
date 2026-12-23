-- Give the maker's role a login (design/slop/ARCHITECTURE.md section 1; D38).
--
-- Migration 0023 makes crossy_slop as 0001 makes the other two service roles: NOLOGIN, holding only its
-- grants. This gives it LOGIN and a password, so the maker connects as it. It is a file of its own because
-- bind-service-roles.sql sets the passwords of the running api and session, and nobody should have to turn
-- those over to start the maker. This names crossy_slop and no other role.
--
-- A person runs it, once, as a privileged role (Supabase `postgres`) over the DIRECT connection:
--
--   psql "$MIGRATION_DATABASE_URL" -v slop_password="$CROSSY_SLOP_DB_PASSWORD" -f deploy/bind-slop-role.sql
--
-- Running it again sets a new password. It cannot run until migration 0023 has been applied.
\set ON_ERROR_STOP on

-- psql takes a variable nobody set, or an empty one, without a word, and the role would then have a login
-- and no password. Dividing by zero is how it is stopped here.
\if :{?slop_password}
\else
  \set slop_password ''
\endif
SELECT 1 / (length(:'slop_password') > 0)::int AS slop_password_is_set;

ALTER ROLE crossy_slop WITH LOGIN PASSWORD :'slop_password';

SELECT rolname, rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname = 'crossy_slop';
