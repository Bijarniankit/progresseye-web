"use client";

import * as React from "react";

export function readFragmentToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const rawHash = window.location.hash;
  if (!rawHash || rawHash === "#") {
    return null;
  }

  const stripped = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  if (stripped.includes("=")) {
    const params = new URLSearchParams(stripped);
    const paramToken = params.get("token")?.trim();
    return paramToken || null;
  }

  try {
    const bare = decodeURIComponent(stripped).trim();
    return bare || null;
  } catch {
    return null;
  }
}

export function clearFragmentHash(): void {
  if (typeof window === "undefined" || !window.location.hash) {
    return;
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

/**
 * Captures the URL fragment token once in a lazy `useState` initializer
 * (safe under React StrictMode double-effects and Next.js SSR hydration),
 * and clears `window.location.hash` on mount via `history.replaceState`.
 */
export function useFragmentToken(): [
  string | null,
  React.Dispatch<React.SetStateAction<string | null>>,
  boolean,
] {
  const [token, setToken] = React.useState<string | null>(() => readFragmentToken());
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    clearFragmentHash();
    setReady(true);
  }, []);

  return [token, setToken, ready];
}
