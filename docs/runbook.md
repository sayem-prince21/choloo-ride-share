# Runbook: deploys, rollbacks, backups and restores

For the people who run Choloo in production. Commands assume you are in the repository
checkout on the server, and use this shorthand:

```bash
C="docker compose -f infra/deploy/docker-compose.prod.yml --env-file infra/deploy/.env.production"
```

## Deploys

### How a change reaches production

1. A commit lands on `main`. **CI** runs (lint, types, tests, builds, migrations).
2. **Release** starts when CI passes. It builds the three images (`choloo-api`,
   `choloo-edge`, `choloo-backup`) and, on the CI machine, rehearses a real deploy with them:
   first deploy, a rolling update and a rollback while 20 requests a second hit the site
   (every one must succeed), then a backup and a restore. Only then are the images pushed
   to `ghcr.io/sayem-prince21/…`, tagged with the commit SHA.
3. If deploys are turned on, the **Deploy to production** job waits for a person to
   approve it, then runs `infra/deploy/deploy.sh <sha>` on the server over SSH.

`deploy.sh` pulls the images, takes a backup, runs migrations, then replaces `api-1`,
`api-2`, `api-3` one at a time. Each must turn healthy before the next is touched; Nginx is
reloaded after each one so it sends traffic to the new container. If a copy doesn't turn
healthy, the copies already replaced go back to the previous version and the deploy stops.
The edge container (Nginx and the admin app) is only replaced when something in it
changed: its image is tagged by its content (`infra/deploy/edge-tag.sh`).

### One-time server setup

1. A Linux server with Docker and Git, in a Bangladeshi data centre (BRTA data rule).
2. `git clone https://github.com/sayem-prince21/choloo-ride-share.git /srv/choloo`
3. `cp infra/deploy/env.production.example infra/deploy/.env.production` and fill it in
   (`openssl rand -hex 32` for each secret). Keep an encrypted copy of this file off the
   server (password manager): without it, backups can be restored but nothing else.
4. Let the server pull images: on GitHub, create a fine-grained token with only
   "read packages", then `docker login ghcr.io -u <github user>` with it.
5. First deploy by hand: `infra/deploy/deploy.sh <sha of main>`.

### Turning on automatic deploys

In the repository settings on GitHub:

- **Environments → New environment `production`**. Add yourself under _Required reviewers_,
  so no deploy happens without a click. Add these environment secrets:
  - `DEPLOY_HOST`: the server's address. `DEPLOY_USER`: a user in the `docker` group.
  - `DEPLOY_SSH_KEY`: a private key made only for deploys (`ssh-keygen -t ed25519`), whose
    public key is in that user's `~/.ssh/authorized_keys`.
  - `DEPLOY_KNOWN_HOSTS`: the output of `ssh-keyscan <server>` (checked, so a fake server
    can't receive the deploy).
  - `DEPLOY_PATH`: `/srv/choloo`.
- **Variables → `DEPLOY_ENABLED` = `true`**.

Release pushes the images with the workflow's own token. If its **Push images** step says
ghcr.io refused, either set _Settings → Actions → General → Workflow permissions_ to
"Read and write", or create a classic token with only `write:packages` and add it as the
repository secret `GHCR_TOKEN`.

Until deploys are on, Release still builds, rehearses and pushes images; it just doesn't
deploy.

### Deploy or roll back by hand

```bash
infra/deploy/deploy.sh <commit sha>     # any commit Release has pushed images for
infra/deploy/deploy.sh rollback         # back to the version before the current one
cat infra/deploy/.deployed-tag infra/deploy/.previous-tag
```

A rollback replaces the code only; it never undoes a migration. That is safe because
migrations must be "expand" only (deployment.md, "Database migrations after launch"):
the previous version keeps working on the newer schema. If a migration itself was wrong,
write a new migration that fixes it and deploy that, or restore (below) as a last resort.

### When a deploy fails

- "did not become healthy": the log lines printed after it say why (usually a missing env
  variable or a migration the new code expects). The API copies are back on the old
  version; fix and deploy again.
- Migration failed: nothing was replaced. Migrations run in a transaction, so the
  database is as it was. Fix the migration in a new commit.

## Backups

### What is backed up

| Data                                                | How                                                                                                                                                  | Where            |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| PostgreSQL (everything: users, trips, money, audit) | `backup` container: `pg_dump` every 6 h and before every deploy, encrypted with age                                                                  | `BACKUP_BUCKET`  |
| KYC documents                                       | Not by Choloo: turn on **versioning** (and replication if offered) on `STORAGE_BUCKET` at the provider                                               | the provider     |
| `.env.production`                                   | By hand, encrypted, off the server                                                                                                                   | password manager |
| Redis                                               | Not backed up on purpose: live positions, rate limits, caches and the push queue rebuild themselves; queued pushes from the last minutes may be lost | –                |
| Prometheus                                          | Not backed up: 30 days of metrics, nice to have                                                                                                      | –                |

**Recovery point:** at most 6 hours of data lost if the server and its disk are gone (the
read replica, when on another machine, covers a lost disk with seconds of loss). Restoring
takes about as long as downloading the backup plus a few minutes per GB.

Kept: every backup for 14 days, and the first of each month for 12 months
(`BACKUP_KEEP_DAYS`, `BACKUP_KEEP_MONTHS`).

### Setting up backups

1. A bucket at **a different provider or region** than the server (Cloudflare R2,
   Backblaze B2, AWS S3, or a Bangladeshi provider if passenger data must stay in the
   country: check BRTA's rules for backups too). An access key that can only read and write
   that bucket.
2. An encryption key, made **on your own computer, not the server**:
   `age-keygen -o choloo-backup-key.txt`. Put the `# public key: age1…` value in
   `BACKUP_AGE_RECIPIENT`. Store `choloo-backup-key.txt` in two safe places (password
   manager and a printed copy in a safe, for example). **Without it the backups are
   useless; with it, anyone can read them.**
3. Fill in the `BACKUP_*` and `AWS_*` lines of `.env.production`, then `$C up -d backup`.
4. Check: `$C run --rm backup backup.sh manual` ends with `backup: done …`.
5. Optional but recommended: a free check at healthchecks.io in `BACKUP_HEARTBEAT_URL`. It
   emails you when backups stop arriving, which is how backups usually fail.

## Restores

`restore.sh` downloads a backup, checks its checksum, decrypts it, restores it and prints
checks (migrations, counts, newest trip, ledger balanced). It refuses to restore over a
database that has tables unless you add `--replace`.

The private key must be on the machine only during the restore:

```bash
scp choloo-backup-key.txt server:/tmp/key.txt
$C run --rm -v /tmp/key.txt:/run/key.txt:ro -e BACKUP_AGE_IDENTITY_FILE=/run/key.txt backup \
  restore.sh latest "postgres://choloo:<POSTGRES_PASSWORD>@postgres:5432/<database>"
shred -u /tmp/key.txt
```

`latest` can be a specific backup instead, e.g.
`daily/choloo-20270115T060000Z-scheduled.dump.age` (list them with
`$C run --rm --entrypoint sh backup -c 'aws ${BACKUP_S3_ENDPOINT:+--endpoint-url $BACKUP_S3_ENDPOINT} s3 ls s3://$BACKUP_BUCKET/postgres/daily/'`).

### Monthly restore drill (15 minutes)

A backup nobody has restored is a hope, not a backup. Once a month:

1. `$C exec postgres psql -U choloo -c 'CREATE DATABASE restore_drill'`
2. Restore `latest` into `restore_drill` (command above).
3. Check the output: `ledger: balanced`, the newest trip is from the last 6 hours, the
   counts look right next to production.
4. `$C exec postgres psql -U choloo -c 'DROP DATABASE restore_drill'`
5. Write the date and the result in the team's log.

### Disaster: the server is gone

1. New server, set up as in "One-time server setup" with the saved `.env.production`.
2. Start only the database: `$C up -d postgres`.
3. Restore into the empty `choloo` database:
   `… restore.sh latest "postgres://choloo:<POSTGRES_PASSWORD>@postgres:5432/choloo"`
4. `infra/deploy/deploy.sh <last good sha>` (migrations then find nothing to do).
5. Point DNS at the new server. Drivers' and riders' apps reconnect by themselves.

### Undoing a mistake (a bad DELETE, a wrong admin action)

Don't restore over production. Restore the last backup from before the mistake into a
separate database, copy back just the affected rows, and record it in the audit notes.

## Quick checks during an incident

- Admin → System: workers alive, outside services, dead events, failed jobs, replica.
- Prometheus (SSH tunnel, deployment.md "Monitoring") → Alerts.
- `$C ps` and `$C logs --tail 100 api-1`.
- Sentry for new errors since the last deploy; `cat infra/deploy/.deployed-tag` for what's live.
