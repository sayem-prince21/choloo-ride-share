/**
 * True when `error` is Postgres refusing a duplicate on `constraint` (SQLSTATE 23505).
 * Drizzle wraps the driver error, so look at `cause` first.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const pg = ((error as { cause?: unknown } | null)?.cause ?? error) as {
    code?: string
    constraint?: string
  } | null
  return pg?.code === '23505' && pg.constraint === constraint
}
