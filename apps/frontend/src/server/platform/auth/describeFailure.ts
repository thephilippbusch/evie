/**
 * Names the errors in a failure's cause chain, such as `DrizzleQueryError > Error (ECONNREFUSED)`,
 * for the log. Messages stay out: Drizzle quotes the query's parameters in them, and those hold
 * session tokens and password hashes.
 */
export const describeFailure = (failure: unknown): string => {
  const names: Array<string> = [];
  let current = failure;
  while (current instanceof Error && names.length < 5) {
    const code = "code" in current && typeof current.code === "string" ? ` (${current.code})` : "";
    names.push(`${current.name}${code}`);
    current = current.cause;
  }
  return names.join(" > ") || typeof failure;
};
