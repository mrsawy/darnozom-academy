import { NextResponse } from 'next/server';
import { createNatsRequest } from '@/lib/utils/createNatsRequest';
import type { ResolvedCustomDomain } from '@darnozom/shared-types';

interface CachedResolution {
  data: ResolvedCustomDomain | null;
  expiresAt: number;
}

const memoryCache = new Map<string, CachedResolution>();
const POSITIVE_TTL_MS = process.env.NODE_ENV === 'production' ? 2 * 60 * 1000 : 2_000;
const NEGATIVE_TTL_MS = process.env.NODE_ENV === 'production' ? 20 * 1000 : 0;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawHost = searchParams.get('host')?.trim().toLowerCase() ?? '';
  const hostname = rawHost.replace(/:\d+$/, '').replace(/\.+$/, '');

  if (!hostname) {
    return NextResponse.json({ error: 'Missing host' }, { status: 400 });
  }

  const now = Date.now();
  const hit = memoryCache.get(hostname);
  if (hit && hit.expiresAt > now) {
    if (!hit.data) {
      return NextResponse.json({ error: 'Domain not found' }, { status: 404 });
    }
    return NextResponse.json(hit.data);
  }

  const result = await createNatsRequest<ResolvedCustomDomain | null>(
    'organization.domain.resolve',
    { hostname }
  );

  if (!result || 'err' in result) {
    memoryCache.set(hostname, { data: null, expiresAt: now + NEGATIVE_TTL_MS });
    return NextResponse.json({ error: 'Domain not found' }, { status: 404 });
  }

  memoryCache.set(hostname, { data: result, expiresAt: now + POSITIVE_TTL_MS });
  return NextResponse.json(result);
}
