import { safeRedirect } from "./safeRedirect";

/** The sign-in page, which returns the reader to `redirectTo` afterwards when it is a path on this site. */
export const signInHref = (redirectTo: unknown): string => {
  const path = safeRedirect(redirectTo);
  return path === undefined ? "/sign-in" : `/sign-in?${new URLSearchParams({ redirectTo: path })}`;
};
