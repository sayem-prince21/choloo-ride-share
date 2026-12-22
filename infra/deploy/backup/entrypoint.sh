#!/bin/sh
# With no arguments: run backup.sh on BACKUP_SCHEDULE (cron, UTC). Otherwise run the given
# command, e.g. `restore.sh latest postgres://…` or `backup.sh before-deploy`.
set -eu
if [ "$#" -gt 0 ]; then exec "$@"; fi
# Default every 6 hours: 00:00, 06:00, 12:00, 18:00 Dhaka (UTC+6).
SCHEDULE="${BACKUP_SCHEDULE:-0 0,6,12,18 * * *}"
# cron starts jobs with an empty environment, so hand the settings over in a file.
env | grep -E '^(DATABASE_URL|BACKUP_|AWS_)' | sed "s/'/'\\\\''/g; s/=\(.*\)/='\1'/; s/^/export /" > /etc/backup.env
chmod 600 /etc/backup.env
echo "$SCHEDULE . /etc/backup.env && /usr/local/bin/backup.sh scheduled" > /etc/crontabs/root
echo "backup: schedule '$SCHEDULE' (UTC)"
exec crond -f -l 6
