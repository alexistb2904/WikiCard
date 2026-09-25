export const SESSION_REFRESH_EVENT = "wikicard:session-refreshed";
export const SESSION_REFRESH_STORAGE_KEY = "wikicard:session-refreshed-at";

function signalSessionRefreshed() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SESSION_REFRESH_EVENT));
  try {
    window.localStorage.setItem(SESSION_REFRESH_STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage may be disabled; the same-tab event is still enough.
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

  async function refresh(): Promise<boolean> {
    if (!refreshPromise) {
      refreshPromise = fetcher(`${baseUrl}/auth/refresh`, { method: "POST", credentials: "include" })
        .then((response) => {
          if (response.ok) { expiredNotified = false; signalSessionRefreshed(); return true; }
          if (response.status === 401) return false;
          throw new ApiError(response.status, "Impossible de renouveler la session");
        }).finally(() => { refreshPromise = undefined; });
    }
    return refreshPromise;
  }

  return async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    const request = () => fetcher(`${baseUrl}${path}`, { ...init, credentials: "include", headers });
    let response = await request();
    if (response.status === 401 && !path.startsWith("/auth/")) {
      await refresh().catch(() => false);
      response = await request();
      if (response.status === 401 && !expiredNotified) { expiredNotified = true; onSessionExpired(); }
    }
    if (response.ok) expiredNotified = false;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(response.status, payload.message ?? `API error ${response.status}`);
    return payload as T;
  };
}
