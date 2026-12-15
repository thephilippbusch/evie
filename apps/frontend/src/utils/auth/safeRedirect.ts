/**
 * `value` when it is a path on this site, such as `/events/1?tab=guests`, to send the reader back
 * to after sign-in; `undefined` otherwise. It rejects what a browser would read as another origin:
 * a full URL, `//host`, `/\host`, and control characters, which browsers drop from URLs.
 */
export const safeRedirect = (value: unknown): string | undefined => {
  if (typeof value !== "string" || !value.startsWith("/")) {
    return undefined;
  }
  if (value.startsWith("//") || value.includes("\\") || hasControlCharacter(value)) {
    return undefined;
  }
  return value;
};

const hasControlCharacter = (value: string) =>
  [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
