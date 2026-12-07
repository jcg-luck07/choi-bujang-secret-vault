import config from '../aleph.config.json' with { type: 'json' };
import { publishableKey } from '../src/supabase-public.mjs';

const project = new URL(config.identityProvider.issuer).origin;
const app = new URL(config.publicAppUrl).origin;
const bearer = /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u;
const paths = new Map([
  ['password', '/auth/v1/token?grant_type=password'],
  ['refresh', '/auth/v1/token?grant_type=refresh_token'],
  ['logout', '/auth/v1/logout?scope=local'],
]);

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ msg: 'Method not allowed' });
  }
  const preview = process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`;
  if (!request.headers.origin || ![app, preview].includes(request.headers.origin)) {
    return response.status(403).json({ msg: 'Origin not allowed' });
  }
  const action = new URL(request.url, app).searchParams.get('action');
  if (!paths.has(action)) return response.status(400).json({ msg: 'Unsupported auth action' });

  const headers = {
    apikey: publishableKey,
    Authorization: `Bearer ${publishableKey}`,
    'Content-Type': 'application/json',
  };
  let payload;
  if (action === 'password') {
    const { email, password } = request.body ?? {};
    if (typeof email !== 'string' || !email || email.length > 254
        || typeof password !== 'string' || !password || password.length > 1024) {
      return response.status(400).json({ msg: 'Invalid sign-in request' });
    }
    payload = { email, password };
  } else if (action === 'refresh') {
    const { refresh_token } = request.body ?? {};
    if (typeof refresh_token !== 'string' || !refresh_token || refresh_token.length > 4096) {
      return response.status(400).json({ msg: 'Invalid refresh request' });
    }
    payload = { refresh_token };
  } else {
    const token = request.headers.authorization;
    if (typeof token !== 'string' || token.length > 8192 || !bearer.test(token)) {
      return response.status(401).json({ msg: 'Login required' });
    }
    headers.Authorization = token;
  }

  try {
    const upstream = await fetch(new URL(paths.get(action), project), {
      method: 'POST', headers, redirect: 'error',
      body: payload && JSON.stringify(payload), signal: AbortSignal.timeout(8000),
    });
    if (upstream.status === 204) return response.status(204).end();
    return response.status(upstream.status).json(await upstream.json());
  } catch {
    return response.status(502).json({ msg: 'Authentication service unavailable' });
  }
}
