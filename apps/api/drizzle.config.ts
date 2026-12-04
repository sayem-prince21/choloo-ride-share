import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// Locally DATABASE_URL comes from .env; in CI it is already in the environment.
if (existsSync('.env')) process.loadEnvFile('.env')

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  extensionsFilters: ['postgis'],
})
