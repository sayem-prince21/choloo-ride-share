#!/bin/bash
# Runs once, when the primary's data folder is first created (docker-entrypoint-initdb.d).
# Creates the role the read replica copies from, and lets it in from the private network.
# An existing database needs the same two steps by hand: see docs/deployment.md.
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --set=pw="$REPLICATION_PASSWORD" <<'SQL'
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD :'pw';
SQL
echo "host replication replicator samenet scram-sha-256" >> "$PGDATA/pg_hba.conf"
