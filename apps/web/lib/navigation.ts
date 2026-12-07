/**
 * Only allow redirects to pages on OUR site (e.g. "/projects/abc").
 * Anything else ("https://evil.com", "//evil.com", "javascript:...") falls back to "/".
 * Never pass an unchecked URL to router.push: it can run scripts.
 */
export function safeNext(next: string | null | undefined, fallback = "/") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** "/login?next=/projects/abc" */
export const withNext = (path: string, next: string) => `${path}?next=${encodeURIComponent(next)}`;

// ---- A prompt typed while logged out, kept until the user has logged in -----

const KEY = "pendingPrompt";
export const savePendingPrompt = (prompt: string) => sessionStorage.setItem(KEY, prompt);
export const readPendingPrompt = () => sessionStorage.getItem(KEY);
export const clearPendingPrompt = () => sessionStorage.removeItem(KEY);
