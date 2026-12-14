const base = (import.meta.env.VITE_GATEWAY_URL as string | undefined) ?? 'http://localhost:3002';

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) }
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.detail ?? problem.title ?? response.statusText);
  }
  return response;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  return (await request(path, init)).json() as Promise<T>;
}

export async function apiText(path: string): Promise<string> {
  return (await request(path)).text();
}

export async function loginAs(user: string): Promise<void> {
  await request(`/auth/login?user=${encodeURIComponent(user)}&format=json`);
}

export async function logout(): Promise<void> {
  await request('/auth/logout', { method: 'POST' });
}
