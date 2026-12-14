import { connection } from 'next/server';

const BASE = process.env.INTERNAL_API_URL || 'http://localhost:4000/api';

/**
 * Server-side fetch to the API with ISR-style revalidation. Returns null on 404.
 * When the API is unreachable during `next build` (e.g. inside `docker build`), the route is
 * switched to request-time rendering instead of failing the build or baking in empty pages.
 */
export async function serverApi<T>(path: string, revalidate = 60): Promise<T | null> {
  const res = await fetch(`${BASE}${path}`, { next: { revalidate }, headers: { accept: 'application/json' } }).catch(() => null);
  if (!res) {
    if (process.env.NEXT_PHASE === 'phase-production-build') await connection();
    throw new Error('API unreachable');
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
  return res.json() as Promise<T>;
}
