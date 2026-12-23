export type SafeUser = {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  emailVerifiedAt: string | null;
  isPlatformAdmin: boolean;
  isActive: boolean;
  createdAt: string;
};

export type ApiErrorBody = {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string | null;
};

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string | null
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api/v1";

type JsonBody = Record<string, unknown> | unknown[];

export type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: BodyInit | JsonBody | null;
  anonymous?: boolean;
  skipAuthRefresh?: boolean;
};

type RefreshResult = {
  accessToken: string;
  user: SafeUser;
};

let accessToken: string | null = null;
let refreshPromise: Promise<RefreshResult | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function performRefresh(): Promise<RefreshResult | null> {
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });

    if (!response.ok) {
      accessToken = null;
      return null;
    }

    const data = (await response.json()) as RefreshResult;
    accessToken = data.accessToken;
    return data;
  } catch {
    accessToken = null;
    return null;
  }
}

async function runRefreshWithLock(): Promise<RefreshResult | null> {
  if (
    typeof navigator === "undefined" ||
    !("locks" in navigator)
  ) {
    return performRefresh();
  }

  const result = await navigator.locks.request(
    "docutrace-auth-refresh",
    () => performRefresh()
  );

  return result;
}

export function refreshSession(): Promise<RefreshResult | null> {
  if (!refreshPromise) {
    const promise = runRefreshWithLock().finally(() => {
      if (refreshPromise === promise) {
        refreshPromise = null;
      }
    });

    refreshPromise = promise;
  }

  return refreshPromise;
}

function isJsonBody(body: unknown): body is JsonBody {
  if (body === null || typeof body !== "object") {
    return false;
  }

  return !(
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof URLSearchParams ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    body instanceof ReadableStream
  );
}

async function request<T>(
  path: string,
  options: ApiRequestOptions,
  retried: boolean
): Promise<T> {
  const {
    body,
    anonymous = false,
    skipAuthRefresh = false,
    headers: inputHeaders,
    ...init
  } = options;

  const headers = new Headers(inputHeaders);

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  let requestBody: BodyInit | undefined;

  if (body !== undefined && body !== null) {
    if (isJsonBody(body)) {
      requestBody = JSON.stringify(body);

      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    } else {
      requestBody = body as BodyInit;

      if (body instanceof FormData) {
        headers.delete("Content-Type");
      }
    }
  }

  if (!anonymous && accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  const response = await fetch(`${API_BASE}${normalizedPath}`, {
    ...init,
    headers,
    body: requestBody,
    credentials: "include",
    cache: init.cache ?? "no-store",
  });

  if (
    response.status === 401 &&
    !retried &&
    !skipAuthRefresh
  ) {
    const refreshed = await refreshSession();

    if (refreshed) {
      return request<T>(path, options, true);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType =
    response.headers.get("content-type") ?? "";

  const payload: unknown = contentType.includes(
    "application/json"
  )
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    const errorBody = (
      payload as { error?: Partial<ApiErrorBody> } | null
    )?.error;

    throw new ApiError(
      response.status,
      errorBody?.code ?? `HTTP_${response.status}`,
      errorBody?.message ?? "Request failed",
      errorBody?.details,
      errorBody?.requestId ?? null
    );
  }

  return payload as T;
}

export function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  return request<T>(path, options, false);
}
