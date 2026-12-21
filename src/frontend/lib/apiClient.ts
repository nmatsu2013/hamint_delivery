const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';
const TOKEN_KEY = 'hamint_token_v2';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export interface ApiRequestOptions {
  token?: string | null;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

type TokenOption = string | null | undefined | ApiRequestOptions;

function normalizeOptions(option?: TokenOption): ApiRequestOptions {
  if (option === undefined || option === null || typeof option === 'string') {
    return { token: option };
  }
  return option;
}

function isAbortError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'AbortError';
}

async function request<T>(
  path: string,
  options: ApiRequestOptions & { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };
  const token = options.token === undefined ? getAuthToken() : options.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiError(
      'APIサーバーに接続できません。`npm run dev` でサーバーが起動しているか確認してください。',
      0,
      'NETWORK_ERROR',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  const contentType = response.headers.get('content-type') ?? '';
  let payload: unknown = null;
  if (text) {
    if (contentType.includes('application/json')) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = { error: { message: text.trim().slice(0, 300) } };
      }
    } else {
      payload = { error: { message: text.trim().slice(0, 300) } };
    }
  }
  if (!response.ok) {
    const errorBody = payload as
      | { error?: { message?: string; code?: string; details?: unknown } }
      | null;
    const message =
      response.status === 500 && !errorBody?.error?.message
        ? 'APIサーバーで500エラーが発生しました。APIサーバーの起動とDBマイグレーション（npm run db:migrate）を確認してください。'
        : (errorBody?.error?.message ?? `APIエラー (${response.status})`);
    throw new ApiError(
      message,
      response.status,
      errorBody?.error?.code ?? 'API_ERROR',
      errorBody?.error?.details,
    );
  }
  return payload as T;
}

async function requestForm<T>(
  path: string,
  formData: FormData,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers ?? {}) };
  const token = options.token === undefined ? getAuthToken() : options.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers,
      body: formData,
      signal: options.signal,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError('APIサーバーに接続できません。', 0, 'NETWORK_ERROR');
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = { error: { message: text.trim().slice(0, 300) } };
    }
  }
  if (!response.ok) {
    const errorBody = payload as { error?: { message?: string; code?: string; details?: unknown } } | null;
    throw new ApiError(
      errorBody?.error?.message ?? `APIエラー (${response.status})`,
      response.status,
      errorBody?.error?.code ?? 'API_ERROR',
      errorBody?.error?.details,
    );
  }
  return payload as T;
}

export const api = {
  get<T>(path: string, options?: TokenOption): Promise<T> {
    return request<T>(path, normalizeOptions(options));
  },
  post<T>(path: string, body?: unknown, options?: TokenOption): Promise<T> {
    return request<T>(path, { method: 'POST', body, ...normalizeOptions(options) });
  },
  postForm<T>(path: string, formData: FormData, options?: ApiRequestOptions): Promise<T> {
    return requestForm<T>(path, formData, options ?? {});
  },
  patch<T>(path: string, body?: unknown, options?: TokenOption): Promise<T> {
    return request<T>(path, { method: 'PATCH', body, ...normalizeOptions(options) });
  },
  put<T>(path: string, body?: unknown, options?: TokenOption): Promise<T> {
    return request<T>(path, { method: 'PUT', body, ...normalizeOptions(options) });
  },
  delete<T>(path: string, options?: TokenOption): Promise<T> {
    return request<T>(path, { method: 'DELETE', ...normalizeOptions(options) });
  },
};
