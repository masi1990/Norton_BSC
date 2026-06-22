import { clearAccessToken, getAccessToken } from "./auth-token";

export const getApiBaseUrl = () => {
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_API_URL ?? window.location.origin;
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
};

export const apiUrl = (path: string) => `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

export const authJsonHeaders = (): HeadersInit => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

export const authHeaders = (): HeadersInit => {
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

export async function apiBlob(path: string): Promise<Blob> {
  const res = await fetch(apiUrl(path), { headers: authHeaders() });
  if (res.status === 401) {
    if (typeof window !== "undefined") {
      clearAccessToken();
      const pathOnly = window.location.pathname;
      if (pathOnly !== "/login" && !pathOnly.startsWith("/login/")) {
        const full = `${pathOnly}${window.location.search}`;
        window.location.assign(`/login?next=${encodeURIComponent(full)}`);
      }
    }
    throw new Error("Unauthorized");
  }
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status}`);
  }
  return res.blob();
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const merged = new Headers();
  const auth = new Headers(authJsonHeaders());
  auth.forEach((v, k) => merged.set(k, v));
  if (init.headers) {
    new Headers(init.headers).forEach((v, k) => merged.set(k, v));
  }
  const res = await fetch(apiUrl(path), { ...init, headers: merged });
  if (res.status === 401) {
    if (typeof window !== "undefined") {
      clearAccessToken();
      const pathOnly = window.location.pathname;
      if (pathOnly !== "/login" && !pathOnly.startsWith("/login/")) {
        const full = `${pathOnly}${window.location.search}`;
        window.location.assign(`/login?next=${encodeURIComponent(full)}`);
      }
    }
    throw new Error("Unauthorized");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      details?: { path?: string; message?: string }[];
    };
    let msg = body.error || `Request failed: ${res.status}`;
    if (body.details?.length) {
      const detailText = body.details
        .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .filter(Boolean)
        .join(". ");
      if (detailText) {
        msg = msg === "Validation failed" ? detailText : `${msg} (${detailText})`;
      }
    }
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = body.code;
    throw err;
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
