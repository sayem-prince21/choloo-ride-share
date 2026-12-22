# Backup runner: pg_dump/pg_restore matching the database's major version (16), age for
# encryption, the AWS CLI for any S3-compatible storage, and busybox crond for the schedule.
FROM postgres:16-alpine
RUN apk add --no-cache age aws-cli
COPY infra/deploy/backup/backup.sh infra/deploy/backup/restore.sh infra/deploy/backup/entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
