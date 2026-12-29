import type {
  AdminRun,
  AdminRunUpdate,
  AdminSummary,
  AdminUser,
  AdminUserUpdate,
  CreatePostInput,
  FieldErrors,
  RunPost,
  RunningProfileInput,
  User,
} from '../types';

const TOKEN_STORAGE_KEY = 'chuanwing:jwt';

export class ApiError extends Error {
  readonly status: number;
  readonly fields: FieldErrors;
  readonly code?: string;

  constructor(message: string, status = 0, fields: FieldErrors = {}, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

interface ErrorPayload {
  error?: unknown;
  message?: unknown;
  fields?: unknown;
  code?: unknown;
}

export function getStoredToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function storeToken(token: string) {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Storage can be unavailable in hardened/private browsing; the current tab
    // still keeps the user object in React state until reload.
  }
}

/** APIs/edge proxies may send an object like `{error:{message:...}}`. */
function errorText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['message', 'error', 'detail', 'code']) {
      const nested = errorText(record[key]);
      if (nested) return nested;
    }
  }
  return '';
}

function fallbackErrorMessage(status: number): string {
  if (status === 404) {
    return 'ไม่พบข้อมูลที่ต้องการ กรุณาลองใหม่อีกครั้ง';
  }
  if (status >= 500) {
    return 'ยังโหลดข้อมูลไม่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง';
  }
  return 'ทำรายการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Nothing else to clear.
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  const token = getStoredToken();
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // A non-JSON response is handled as a generic failure below.
  }

  if (!response.ok) {
    const data = (payload ?? {}) as ErrorPayload;
    const fields =
      data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields)
        ? (data.fields as FieldErrors)
        : {};
    throw new ApiError(
      errorText(data.error) || errorText(data.message) || fallbackErrorMessage(response.status),
      response.status,
      fields,
      typeof data.code === 'string' ? data.code : undefined,
    );
  }

  return payload as T;
}

// ---------------------------------------------------------------------------
// Auth (JWT is stored as a bearer token)
// ---------------------------------------------------------------------------

export async function registerAccount(input: {
  username: string;
  password: string;
  birthDate?: string | null;
}): Promise<User> {
  const data = await request<{ token: string; user: User }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  storeToken(data.token);
  return data.user;
}

export async function loginAccount(input: { username: string; password: string }): Promise<User> {
  const data = await request<{ token: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  storeToken(data.token);
  return data.user;
}

export async function getMe(): Promise<User | null> {
  if (!getStoredToken()) return null;
  try {
    const data = await request<{ user: User }>('/api/auth/me');
    return data.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      clearStoredToken();
      return null;
    }
    throw error;
  }
}

export function logoutAccount() {
  clearStoredToken();
}

export async function updateRunningProfile(input: RunningProfileInput): Promise<User> {
  const data = await request<{ user: User }>('/api/me/running', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.user;
}

// ---------------------------------------------------------------------------
// Running events
// ---------------------------------------------------------------------------

export async function listPosts(): Promise<RunPost[]> {
  const data = await request<{ posts: RunPost[] }>('/api/posts');
  return data.posts;
}

export async function getPost(id: string): Promise<RunPost> {
  const data = await request<{ post: RunPost }>(`/api/posts/${encodeURIComponent(id)}`);
  return data.post;
}

export async function createPost(input: CreatePostInput): Promise<RunPost> {
  const data = await request<{ post: RunPost }>('/api/posts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.post;
}

export async function updatePost(id: string, input: CreatePostInput): Promise<RunPost> {
  const data = await request<{ post: RunPost }>(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.post;
}

export async function joinPost(id: string, input: { code?: string }): Promise<RunPost> {
  const data = await request<{ post: RunPost }>(`/api/posts/${encodeURIComponent(id)}/join`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.post;
}

export async function joinPostByCode(code: string): Promise<RunPost> {
  const data = await request<{ post: RunPost }>('/api/posts/join-by-code', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  return data.post;
}

export async function leavePost(id: string): Promise<RunPost> {
  const data = await request<{ post: RunPost }>(`/api/posts/${encodeURIComponent(id)}/leave`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return data.post;
}

export async function deletePost(id: string): Promise<void> {
  await request<void>(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------------------
// Admin console
// ---------------------------------------------------------------------------

export async function getAdminSummary(): Promise<AdminSummary> {
  const data = await request<{ summary: AdminSummary }>('/api/admin/summary');
  return data.summary;
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const data = await request<{ users: AdminUser[] }>('/api/admin/users');
  return data.users;
}

export async function listAdminRuns(): Promise<AdminRun[]> {
  const data = await request<{ runs: AdminRun[] }>('/api/admin/runs');
  return data.runs;
}

export async function updateAdminUser(id: string, input: AdminUserUpdate): Promise<AdminUser> {
  const data = await request<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function deleteAdminUser(id: string): Promise<void> {
  await request<void>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function updateAdminRun(id: string, input: AdminRunUpdate): Promise<AdminRun> {
  const data = await request<{ run: AdminRun }>(`/api/admin/runs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.run;
}

export async function deleteAdminRun(id: string): Promise<void> {
  await request<void>(`/api/admin/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function addAdminParticipant(runId: string, userId: string): Promise<AdminRun> {
  const data = await request<{ run: AdminRun }>(
    `/api/admin/runs/${encodeURIComponent(runId)}/participants`,
    { method: 'POST', body: JSON.stringify({ userId }) },
  );
  return data.run;
}

export async function removeAdminParticipant(runId: string, participantKey: string): Promise<AdminRun> {
  const data = await request<{ run: AdminRun }>(
    `/api/admin/runs/${encodeURIComponent(runId)}/participants/${encodeURIComponent(participantKey)}`,
    { method: 'DELETE' },
  );
  return data.run;
}
