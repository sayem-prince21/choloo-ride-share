#!/bin/sh
# Restores a backup made by backup.sh into a database, then checks it.
#
#   restore.sh <key|latest> <target database URL>
#
# The age private key comes from BACKUP_AGE_IDENTITY_FILE (a file, never an env var or the
# server's disk for long: bring it for the restore, delete it after). By default it refuses
# to restore over a database that has tables, so a drill can't wipe production by mistake;
# pass --replace to restore over one on purpose.
set -eu

KEY="${1:?usage: restore.sh <key|latest> <target database URL> [--replace]}"
TARGET="${2:?usage: restore.sh <key|latest> <target database URL> [--replace]}"
REPLACE="${3:-}"
: "${BACKUP_BUCKET:?}" "${BACKUP_AGE_IDENTITY_FILE:?}"
PREFIX="${BACKUP_PREFIX:-postgres}"
S3="aws s3 ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if [ "$KEY" = latest ]; then
  KEY="daily/$($S3 ls "s3://$BACKUP_BUCKET/$PREFIX/daily/" | awk '{print $4}' | grep '\.dump\.age$' | sort | tail -1)"
  [ "$KEY" = "daily/" ] && { echo "no backups found" >&2; exit 1; }
fi
echo "restore: $KEY"
$S3 cp --quiet "s3://$BACKUP_BUCKET/$PREFIX/$KEY" "$TMP/db.dump.age"
$S3 cp --quiet "s3://$BACKUP_BUCKET/$PREFIX/$KEY.sha256" "$TMP/sha"
[ "$(sha256sum "$TMP/db.dump.age" | cut -d' ' -f1)" = "$(cut -d' ' -f1 "$TMP/sha")" ] \
  || { echo "checksum mismatch: the file is damaged" >&2; exit 1; }
age --decrypt --identity "$BACKUP_AGE_IDENTITY_FILE" --output "$TMP/db.dump" "$TMP/db.dump.age"

# spatial_ref_sys comes with PostGIS itself, not from a restore.
TABLES=$(psql "$TARGET" -tAc "select count(*) from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys'")
if [ "$TABLES" -gt 0 ] && [ "$REPLACE" != --replace ]; then
  echo "the target database already has $TABLES tables; pass --replace to restore over it" >&2
  exit 1
fi
if [ "$REPLACE" = --replace ]; then
  # A full restore over an existing database: start from empty schemas. (pg_restore --clean
  # can't drop the constraints of monthly partitions one by one.)
  echo "restore: emptying the target database"
  psql "$TARGET" -v ON_ERROR_STOP=1 -q <<'SQL'
SET client_min_messages = warning;
DROP SCHEMA IF EXISTS drizzle CASCADE;
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
SQL
fi
psql "$TARGET" -qc 'CREATE EXTENSION IF NOT EXISTS postgis' 2> /dev/null
pg_restore --no-owner --no-privileges --exit-on-error --dbname "$TARGET" "$TMP/db.dump"

echo "restore: checking"
psql "$TARGET" -v ON_ERROR_STOP=1 -At <<'SQL'
SELECT 'migrations applied: ' || count(*) FROM drizzle.__drizzle_migrations;
SELECT 'users: ' || count(*) FROM users;
SELECT 'trips: ' || count(*) || ', newest ' || coalesce(max(requested_at)::text, 'none') FROM trips;
SELECT 'payments: ' || count(*) FROM payments;
-- The ledger must balance: every transaction's debits equal its credits.
SELECT CASE WHEN count(*) = 0 THEN 'ledger: balanced'
            ELSE 'LEDGER NOT BALANCED for ' || count(*) || ' transactions' END
FROM (SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
      HAVING sum(CASE WHEN direction = 'debit' THEN amount_poisha ELSE -amount_poisha END) <> 0) unbalanced;
SQL
echo "restore: done"
