export const SESSION_REFRESH_EVENT = "wikicard:session-refreshed";
export const SESSION_REFRESH_STORAGE_KEY = "wikicard:session-refreshed-at";

const SESSION_REFRESH_LOCK = "wikicard:session-refresh";
const PEER_REFRESH_WINDOW_MS = 5_000;

function signalSessionRefreshed() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SESSION_REFRESH_EVENT));
  try {
    window.localStorage.setItem(SESSION_REFRESH_STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage may be disabled; the same-tab event is still enough.
  }
}

function wasRecentlyRefreshedByPeer(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const refreshedAt = Number(window.localStorage.getItem(SESSION_REFRESH_STORAGE_KEY));
    return Number.isFinite(refreshedAt) && refreshedAt > 0 && Date.now() - refreshedAt < PEER_REFRESH_WINDOW_MS;
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createApiClient(baseUrl: string, fetcher: typeof fetch, onSessionExpired: () => void) {
  let refreshPromise: Promise<boolean> | undefined;
  let expiredNotified = false;

  async function performRefresh(): Promise<boolean> {
    if (wasRecentlyRefreshedByPeer()) {
      const probe = await fetcher(`${baseUrl}/me`, { credentials: "include" });
      if (probe.ok) {
        expiredNotified = false;
        return true;
      }
      if (probe.status !== 401) throw new ApiError(probe.status, "Impossible de vérifier la session");
    }

    const response = await fetcher(`${baseUrl}/auth/refresh`, { method: "POST", credentials: "include" });
    if (response.ok) {
      expiredNotified = false;
      signalSessionRefreshed();
      return true;
    }
    if (response.status === 401) return false;
    throw new ApiError(response.status, "Impossible de renouveler la session");
  }

  async function refresh(): Promise<boolean> {
    if (!refreshPromise) {
      const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
      const pendingRefresh: Promise<boolean> = locks
        ? locks.request(SESSION_REFRESH_LOCK, () => performRefresh()).then((result) => result)
        : performRefresh();
      refreshPromise = pendingRefresh.finally(() => {
        refreshPromise = undefined;
      });
    }
    return refreshPromise;
  }

  return async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    const request = () => fetcher(`${baseUrl}${path}`, { ...init, credentials: "include", headers });

    let response = await request();
    if (response.status === 401 && !path.startsWith("/auth/")) {
      // A transient refresh failure (network, 429, 5xx) must never log the user out.
      // Only a confirmed 401 after retrying with the latest cookies expires the session.
      await refresh();
      response = await request();
      if (response.status === 401 && !expiredNotified) {
        expiredNotified = true;
        onSessionExpired();
      }
    }

    if (response.ok) expiredNotified = false;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(response.status, payload.message ?? `API error ${response.status}`);
    return payload as T;
  };
}
