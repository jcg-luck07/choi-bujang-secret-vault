import { createClient } from '@supabase/supabase-js';
import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from './verify-login.mjs';

let clients;

export function getResourceClients() {
  if (!clients) {
    const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
    if (!SUPABASE_SECRET_KEY || SUPABASE_URL?.replace(/\/$/u, '') !== new URL(config.identityProvider.issuer).origin) {
      throw new Error('RESOURCES_UNAVAILABLE');
    }
    const database = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    clients = { database, verify: createLoginVerifier({ config, supabaseClient: database }) };
  }
  return clients;
}
