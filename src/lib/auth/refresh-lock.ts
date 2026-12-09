export interface SharedRefreshResult {
  accessToken: string;
  expiresIn: number;
  receivedAt: number;
}

export type CoordinatedRefreshOutcome =
  | { kind: "success"; result: SharedRefreshResult }
  | { kind: "session_lost" }
  | { kind: "transient_failure"; error?: unknown };

type RefreshChannelMessage =
  | { type: "refresh_success"; payload: SharedRefreshResult }
  | { type: "request_recent_refresh" }
  | { type: "session_loss" }
  | { type: "logout" };

const LOCK_NAME = "pe_auth_refresh";
const CHANNEL_NAME = "pe_auth_refresh";
const SHARED_RESULT_WINDOW_MS = 2500;
const CHANNEL_QUERY_TIMEOUT_MS = 40;

let inFlightRefresh: Promise<CoordinatedRefreshOutcome> | null = null;
let lastSharedRefresh: SharedRefreshResult | null = null;
let channelInstance: BroadcastChannel | null = null;
let onExternalSessionLoss: (() => void) | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!channelInstance) {
    channelInstance = new BroadcastChannel(CHANNEL_NAME);
    channelInstance.onmessage = (event: MessageEvent<RefreshChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "refresh_success") {
        lastSharedRefresh = msg.payload;
      } else if (msg.type === "request_recent_refresh") {
        if (
          lastSharedRefresh &&
          Date.now() - lastSharedRefresh.receivedAt < SHARED_RESULT_WINDOW_MS
        ) {
          channelInstance?.postMessage({
            type: "refresh_success",
            payload: lastSharedRefresh,
          } satisfies RefreshChannelMessage);
        }
      } else if (msg.type === "session_loss" || msg.type === "logout") {
        lastSharedRefresh = null;
        onExternalSessionLoss?.();
      }
    };
  }
  return channelInstance;
}

async function queryRecentRefreshFromPeers(
  channel: BroadcastChannel,
): Promise<SharedRefreshResult | null> {
  if (lastSharedRefresh && Date.now() - lastSharedRefresh.receivedAt < SHARED_RESULT_WINDOW_MS) {
    return lastSharedRefresh;
  }

  return new Promise<SharedRefreshResult | null>((resolve) => {
    let settled = false;
    const prevHandler = channel.onmessage;
    const finish = (result: SharedRefreshResult | null) => {
      if (settled) return;
      settled = true;
      channel.onmessage = prevHandler;
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), CHANNEL_QUERY_TIMEOUT_MS);
    channel.onmessage = (event: MessageEvent<RefreshChannelMessage>) => {
      prevHandler?.call(channel, event);
      const msg = event.data;
      if (
        msg?.type === "refresh_success" &&
        Date.now() - msg.payload.receivedAt < SHARED_RESULT_WINDOW_MS
      ) {
        clearTimeout(timer);
        finish(msg.payload);
      }
    };

    channel.postMessage({ type: "request_recent_refresh" } satisfies RefreshChannelMessage);
  });
}

export function registerExternalSessionLossHandler(handler: (() => void) | null): void {
  onExternalSessionLoss = handler;
  getBroadcastChannel();
}

export function broadcastLogout(): void {
  lastSharedRefresh = null;
  getBroadcastChannel()?.postMessage({ type: "logout" } satisfies RefreshChannelMessage);
}

export function resetRefreshLockStateForTests(): void {
  inFlightRefresh = null;
  lastSharedRefresh = null;
  if (channelInstance) {
    channelInstance.close();
    channelInstance = null;
  }
  onExternalSessionLoss = null;
}

/**
 * Serializes refresh across tabs via Web Locks (`navigator.locks`) and
 * reuses recent results (accessToken + expiresIn only) broadcast over `BroadcastChannel`.
 * No `localStorage` or `storage`-event fallback.
 * Falls back to per-tab single-flight when Web Locks or BroadcastChannel is missing.
 */
export async function coordinatedRefresh(
  performRefresh: () => Promise<CoordinatedRefreshOutcome>,
): Promise<CoordinatedRefreshOutcome> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const run = async (): Promise<CoordinatedRefreshOutcome> => {
    const channel = getBroadcastChannel();
    const hasWebLocks =
      typeof navigator !== "undefined" &&
      typeof navigator.locks !== "undefined" &&
      typeof navigator.locks.request === "function";

    if (hasWebLocks && channel) {
      return navigator.locks.request(LOCK_NAME, async () => {
        // Re-check after acquiring the lock (and query peers in case this tab just reloaded)
        const recent = await queryRecentRefreshFromPeers(channel);
        if (recent) {
          lastSharedRefresh = recent;
          return { kind: "success", result: recent };
        }

        const outcome = await performRefresh();
        if (outcome.kind === "success") {
          lastSharedRefresh = outcome.result;
          channel.postMessage({
            type: "refresh_success",
            payload: outcome.result,
          } satisfies RefreshChannelMessage);
        } else if (outcome.kind === "session_lost") {
          lastSharedRefresh = null;
          channel.postMessage({ type: "session_loss" } satisfies RefreshChannelMessage);
        }
        return outcome;
      });
    }

    // Fallback when Web Locks or BroadcastChannel is unavailable: per-tab single-flight only
    const outcome = await performRefresh();
    if (outcome.kind === "session_lost") {
      lastSharedRefresh = null;
      channel?.postMessage({ type: "session_loss" } satisfies RefreshChannelMessage);
    }
    return outcome;
  };

  inFlightRefresh = run().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}
