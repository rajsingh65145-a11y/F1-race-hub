const DEV_FALLBACK_BACKEND_URL = 'http://localhost:4000';

export function resolveBackendBaseUrl(
  rawUrl: unknown = import.meta.env.VITE_API_BASE_URL,
  isDev: boolean = import.meta.env.DEV
): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';

  if (!trimmed) {
    if (isDev) {
      return DEV_FALLBACK_BACKEND_URL;
    }
    throw new Error(
      'Configuration error: VITE_API_BASE_URL is required in production.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Configuration error: VITE_API_BASE_URL ("${trimmed}") is not a valid URL.`
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      'Configuration error: VITE_API_BASE_URL must use http:// or https://.'
    );
  }

  return trimmed.replace(/\/+$/, '');
}

export const API_CONFIG = {
  BACKEND_BASE_URL: resolveBackendBaseUrl(),
  DEFAULT_CACHE_TTL_MS: 5 * 60 * 1000, // 5 minutes
  LIVE_CACHE_TTL_MS: 5 * 1000, // 5 seconds for live timing
  MIN_REQUEST_INTERVAL_MS: 50,
  REQUEST_TIMEOUT_MS: 15000,
} as const;

export interface BackendApiEnvelope<T> {
  success: boolean;
  fromCache?: boolean;
  count?: number;
  data?: T;
  csrfToken?: string;
  message?: string;
  code?: string;
  error?: string;
}

export class ApiError extends Error {
  status: number;
  url: string;
  code?: string;
  isRateLimit: boolean;

  constructor(message: string, status: number, url: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
    this.code = code;
    this.isRateLimit = status === 429;
  }
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

// In-memory CSRF token fallback + single-flight refresh promise (never persisted in storage)
let cachedCsrfToken: string | null = null;
let inFlightRefresh: Promise<boolean> | null = null;

export function setInMemoryCsrfToken(token: string | null): void {
  cachedCsrfToken = token;
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('f1hub_csrf='));
  if (!match) {
    return null;
  }
  return decodeURIComponent(match.slice('f1hub_csrf='.length));
}

async function ensureCsrfToken(): Promise<string | null> {
  const fromCookie = readCsrfCookie();
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) {
    return cachedCsrfToken;
  }

  try {
    const res = await fetch(`${API_CONFIG.BACKEND_BASE_URL}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return null;
    }
    const body = (await res.json()) as { csrfToken?: string };
    if (body.csrfToken) {
      cachedCsrfToken = body.csrfToken;
      return body.csrfToken;
    }
  } catch {
    return null;
  }
  return null;
}

async function executeSingleFlightRefresh(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const csrf = await ensureCsrfToken();
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }

      const res = await fetch(`${API_CONFIG.BACKEND_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers,
      });

      if (!res.ok) {
        return false;
      }

      const body = (await res.json()) as Partial<BackendApiEnvelope<unknown>>;
      if (body.csrfToken) {
        cachedCsrfToken = body.csrfToken;
      }
      return body.success === true;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export interface FetchJsonOptions {
  ttlMs?: number;
  signal?: AbortSignal;
  bypassCache?: boolean;
  rateLimitMs?: number;
}

export async function fetchJson<T>(
  url: string,
  options: FetchJsonOptions = {}
): Promise<T> {
  const {
    ttlMs = API_CONFIG.DEFAULT_CACHE_TTL_MS,
    signal,
    bypassCache = false,
  } = options;

  if (!bypassCache && ttlMs > 0) {
    const cached = responseCache.get(url);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  }

  if (!signal) {
    const existing = inFlightRequests.get(url);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const run = async (): Promise<T> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
      API_CONFIG.REQUEST_TIMEOUT_MS
    );

    const onExternalAbort = () => {
      controller.abort(signal?.reason);
    };
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timeoutId);
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      let response: Response;
      try {
        response = await fetch(url, {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
          },
        });
      } catch (networkErr) {
        if (networkErr instanceof DOMException && networkErr.name === 'AbortError') {
          throw networkErr;
        }
        throw new ApiError(
          `Unable to reach F1 Hub backend at ${API_CONFIG.BACKEND_BASE_URL}. Ensure the backend server is running.`,
          0,
          url,
          'NETWORK_ERROR'
        );
      }

      if (!response.ok) {
        let serverMessage = `Request failed with status ${response.status}`;
        let serverCode: string | undefined;
        try {
          const errBody = (await response.json()) as Partial<BackendApiEnvelope<unknown>>;
          if (typeof errBody?.error === 'string' && errBody.error) {
            serverMessage = errBody.error;
          }
          if (typeof errBody?.code === 'string') {
            serverCode = errBody.code;
          }
        } catch {
          // Ignore non-JSON error bodies
        }

        if (response.status === 429) {
          throw new ApiError(
            serverMessage || 'API rate limit reached. Please wait a moment and try again.',
            429,
            url,
            serverCode
          );
        }

        throw new ApiError(serverMessage, response.status, url, serverCode);
      }

      let data: T;
      try {
        data = (await response.json()) as T;
      } catch {
        throw new ApiError(
          'Received an invalid JSON response from backend.',
          502,
          url,
          'INVALID_JSON'
        );
      }

      if (ttlMs > 0) {
        responseCache.set(url, {
          data,
          expiresAt: Date.now() + ttlMs,
        });
      }

      return data;
    } finally {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  const promise = run();
  if (!signal) {
    inFlightRequests.set(url, promise);
    promise.finally(() => {
      inFlightRequests.delete(url);
    });
  }

  return promise;
}

/**
 * Fetches from the Express backend and unwraps the `{ success, fromCache, data }` envelope.
 */
export async function fetchBackendData<T>(
  path: string,
  options: FetchJsonOptions = {}
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_CONFIG.BACKEND_BASE_URL}${normalizedPath}`;
  const envelope = await fetchJson<BackendApiEnvelope<T>>(url, options);

  if (!envelope || envelope.success !== true || envelope.data === undefined) {
    throw new ApiError(
      envelope?.error || 'Backend returned an invalid or empty response.',
      502,
      url,
      envelope?.code || 'INVALID_ENVELOPE'
    );
  }

  return envelope.data;
}

export interface BackendRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  retryOnExpired?: boolean;
}

/**
 * Authenticated backend request helper with credentials, CSRF protection,
 * and single-flight refresh on expired access tokens.
 */
export async function requestBackend<T>(
  path: string,
  options: BackendRequestOptions = {}
): Promise<BackendApiEnvelope<T>> {
  const {
    method = 'GET',
    body,
    signal,
    retryOnExpired = true,
  } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_CONFIG.BACKEND_BASE_URL}${normalizedPath}`;

  const perform = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };

    if (method !== 'GET') {
      const csrf = await ensureCsrfToken();
      if (csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      return await fetch(url, {
        method,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (networkErr) {
      if (networkErr instanceof DOMException && networkErr.name === 'AbortError') {
        throw networkErr;
      }
      throw new ApiError(
        `Unable to reach F1 Hub backend at ${API_CONFIG.BACKEND_BASE_URL}. Ensure the backend server is running.`,
        0,
        url,
        'NETWORK_ERROR'
      );
    }
  };

  let response = await perform();

  // Attempt single-flight refresh once on expired access token
  if (response.status === 401 && retryOnExpired) {
    let code: string | undefined;
    try {
      const cloned = (await response.clone().json()) as Partial<BackendApiEnvelope<unknown>>;
      code = cloned.code;
    } catch {
      // Ignore parse errors
    }

    if (code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED') {
      const refreshed = await executeSingleFlightRefresh();
      if (refreshed) {
        response = await perform();
      }
    }
  }

  if (response.status === 204) {
    return { success: true };
  }

  let parsed: BackendApiEnvelope<T>;
  try {
    parsed = (await response.json()) as BackendApiEnvelope<T>;
  } catch {
    throw new ApiError(
      'Received an invalid JSON response from backend.',
      502,
      url,
      'INVALID_JSON'
    );
  }

  if (parsed.csrfToken) {
    cachedCsrfToken = parsed.csrfToken;
  }

  if (!response.ok || parsed.success !== true) {
    throw new ApiError(
      parsed.error || `Request failed with status ${response.status}`,
      response.status,
      url,
      parsed.code
    );
  }

  return parsed;
}

export function clearApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}
