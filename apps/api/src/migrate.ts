/**
 * Applies pending database migrations, then exits. Production runs this once per
 * deploy, before the API copies start (see infra/deploy/docker-compose.prod.yml).
 * It needs only DATABASE_URL and none of the development tools.
 */
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'

const url = process.env['DATABASE_URL']
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const pool = new Pool({ connectionString: url })
try {
  await migrate(drizzle(pool), {
    migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
  })
  console.warn('Migrations applied')
} finally {
  await pool.end()
}
