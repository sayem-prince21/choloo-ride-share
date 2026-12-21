#!/bin/bash
# Read replica: on first start, copy the primary (pg_basebackup) and follow it by streaming
# replication; after that, just start. It refuses writes; the API reads history, admin
# lists and reports from it while it is less than REPLICA_MAX_LAG_SECONDS behind.
set -euo pipefail
export PGPASSWORD="$REPLICATION_PASSWORD"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  until pg_isready -h postgres -U replicator; do sleep 2; done
  mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
  gosu postgres pg_basebackup -h postgres -U replicator -D "$PGDATA" -R -X stream -P
fi
exec gosu postgres postgres -c hot_standby=on
