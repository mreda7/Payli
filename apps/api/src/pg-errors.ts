/** Postgres error code of an error, whether raw or wrapped by Drizzle in `cause`. */
export function pgErrorCode(error: unknown): unknown {
  for (let current = error; current instanceof Error; current = current.cause) {
    const { code } = current as { code?: unknown };
    if (code !== undefined) return code;
  }
  return undefined;
}

/** Postgres unique violation, whether raw or wrapped by Drizzle in `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === '23505';
}
