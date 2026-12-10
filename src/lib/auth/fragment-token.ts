"use client";

/**
 * Reads a token from `window.location.hash` once and clears the hash via
 * `window.history.replaceState` so it never remains in browser history or DOM.
 * Intended to be called in a lazy `useState` initializer (safe under React StrictMode).
 */
export function captureFragmentTokenOnce(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const rawHash = window.location.hash;
  if (!rawHash || rawHash === "#") {
    return null;
  }

  const stripped = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  let token: string | null = null;

  if (stripped.includes("=")) {
    const params = new URLSearchParams(stripped);
    const paramToken = params.get("token")?.trim();
    if (paramToken) {
      token = paramToken;
    }
  } else {
    const bare = decodeURIComponent(stripped).trim();
    if (bare) {
      token = bare;
    }
  }

  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return token;
}
