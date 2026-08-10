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

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

const GATEWAY_RETRY_STATUSES = new Set([502, 503, 504]);
const GATEWAY_RETRY_ATTEMPTS = 3;
const GATEWAY_RETRY_BASE_MS = 1200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isGatewayRetryable(error: unknown): boolean {
  return error instanceof ApiRequestError && GATEWAY_RETRY_STATUSES.has(error.status);
}

function isTransientApiError(error: unknown): boolean {
  if (isGatewayRetryable(error)) return true;
  if (error instanceof TypeError) return true;
  if (error instanceof Error && /failed to fetch|network|load failed|aborted/i.test(error.message)) {
    return true;
  }
  return false;
}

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

async function apiJsonOnce<T>(path: string, init: RequestInit = {}): Promise<T> {
  const merged = new Headers();
  const auth = new Headers(authJsonHeaders());
  auth.forEach((v, k) => merged.set(k, v));
  if (init.headers) {
    new Headers(init.headers).forEach((v, k) => merged.set(k, v));
  }
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { ...init, headers: merged });
  } catch (networkError) {
    const message = networkError instanceof Error ? networkError.message : "Network request failed";
    throw new ApiRequestError(message, 503, "NETWORK_ERROR");
  }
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
    throw new ApiRequestError(msg, res.status, (body as { code?: string }).code);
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

/** JSON API helper; retries briefly on 502/503/504 and transient network errors. */
export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= GATEWAY_RETRY_ATTEMPTS; attempt++) {
    try {
      return await apiJsonOnce<T>(path, init);
    } catch (error) {
      lastError = error;
      if (!isTransientApiError(error) || attempt === GATEWAY_RETRY_ATTEMPTS) {
        throw error;
      }
      await sleep(GATEWAY_RETRY_BASE_MS * attempt);
    }
  }
  throw lastError;
}
