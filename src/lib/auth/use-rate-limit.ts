"use client";

import * as React from "react";

export function useRateLimitCountdown() {
  const [retryAfterSeconds, setRetryAfterSeconds] = React.useState(0);

  React.useEffect(() => {
    if (retryAfterSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setRetryAfterSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfterSeconds]);

  const startCountdown = React.useCallback((seconds?: number) => {
    setRetryAfterSeconds(seconds ?? 60);
  }, []);

  const clearCountdown = React.useCallback(() => {
    setRetryAfterSeconds(0);
  }, []);

  return {
    retryAfterSeconds,
    startCountdown,
    clearCountdown,
  };
}
