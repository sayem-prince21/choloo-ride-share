#!/bin/sh
# Backs up the PostgreSQL database: pg_dump → encrypt with age → S3-compatible storage.
# Run by the `backup` container on a schedule (crontab), by deploy.sh before migrations,
# or by hand:  docker compose … run --rm backup backup.sh [label]
#
# Only the age *public* key (BACKUP_AGE_RECIPIENT) is on the server, so a stolen server or
# bucket can't read the backups. Keep the private key offline (see docs/runbook.md).
#
# Keeps: every backup for BACKUP_KEEP_DAYS (14) days, and the first one of each month for
# BACKUP_KEEP_MONTHS (12) months.
set -eu

: "${DATABASE_URL:?}" "${BACKUP_BUCKET:?}" "${BACKUP_AGE_RECIPIENT:?}"
LABEL="${1:-scheduled}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
KEEP_MONTHS="${BACKUP_KEEP_MONTHS:-12}"
PREFIX="${BACKUP_PREFIX:-postgres}"
S3="aws s3 ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT}"
NOW=$(date -u +%Y%m%dT%H%M%SZ)
NAME="choloo-$NOW-$LABEL.dump.age"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

fail() {
  echo "backup FAILED: $1" >&2
  [ -n "${BACKUP_HEARTBEAT_URL:-}" ] && wget -q -O /dev/null "$BACKUP_HEARTBEAT_URL/fail" || true
  exit 1
}

echo "backup: dumping ($LABEL)"
# Custom format: compressed, and pg_restore can restore one table if needed.
pg_dump --format=custom --compress=6 --no-owner --no-privileges "$DATABASE_URL" > "$TMP/db.dump" \
  || fail "pg_dump"
# A dump that pg_restore can't list is not a backup.
pg_restore --list "$TMP/db.dump" > /dev/null || fail "dump is not readable"
age --recipient "$BACKUP_AGE_RECIPIENT" --output "$TMP/db.dump.age" "$TMP/db.dump" || fail "age"
SIZE=$(wc -c < "$TMP/db.dump.age")
SHA=$(sha256sum "$TMP/db.dump.age" | cut -d' ' -f1)

$S3 cp --quiet "$TMP/db.dump.age" "s3://$BACKUP_BUCKET/$PREFIX/daily/$NAME" || fail "upload"
echo "$SHA  $NAME" > "$TMP/sha"
$S3 cp --quiet "$TMP/sha" "s3://$BACKUP_BUCKET/$PREFIX/daily/$NAME.sha256" || fail "upload checksum"

# The first backup of a month is also kept as a monthly one.
MONTH=$(date -u +%Y%m)
if ! $S3 ls "s3://$BACKUP_BUCKET/$PREFIX/monthly/choloo-$MONTH" > /dev/null 2>&1; then
  $S3 cp --quiet "s3://$BACKUP_BUCKET/$PREFIX/daily/$NAME" "s3://$BACKUP_BUCKET/$PREFIX/monthly/$NAME"
  $S3 cp --quiet "s3://$BACKUP_BUCKET/$PREFIX/daily/$NAME.sha256" "s3://$BACKUP_BUCKET/$PREFIX/monthly/$NAME.sha256"
  echo "backup: kept as this month's backup"
fi

# Retention: names start with choloo-YYYYMMDD, so they can be compared as text.
prune() { # folder, oldest date to keep (YYYYMMDD)
  $S3 ls "s3://$BACKUP_BUCKET/$PREFIX/$1/" | awk '{print $4}' | while read -r key; do
    day=$(echo "$key" | sed -n 's/^choloo-\([0-9]\{8\}\)T.*/\1/p')
    if [ -n "$day" ] && [ "$day" -lt "$2" ]; then
      $S3 rm --quiet "s3://$BACKUP_BUCKET/$PREFIX/$1/$key" && echo "backup: removed $1/$key"
    fi
  done
}
prune daily "$(date -u -d "@$(( $(date +%s) - KEEP_DAYS * 86400 ))" +%Y%m%d)"
prune monthly "$(date -u -d "@$(( $(date +%s) - KEEP_MONTHS * 31 * 86400 ))" +%Y%m%d)"

echo "backup: done $PREFIX/daily/$NAME ($SIZE bytes, sha256 $SHA)"
[ -n "${BACKUP_HEARTBEAT_URL:-}" ] && wget -q -O /dev/null "$BACKUP_HEARTBEAT_URL" || true
