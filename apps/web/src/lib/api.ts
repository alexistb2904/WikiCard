import { createApiClient } from "./auth-session";

export { ApiError } from "./auth-session";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

export const api = createApiClient(API_URL, fetch, () => {
  if (window.location.pathname !== "/login") window.location.replace("/login");
});

export function idempotencyKey(): string { return crypto.randomUUID(); }
export const SOCKET_URL = API_URL.startsWith("/") ? window.location.origin : API_URL;
export { API_URL };
