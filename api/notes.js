import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import config from '../aleph.config.json' with { type: 'json' };
import { createLoginVerifier } from '../src/verify-login.mjs';

const collection = '/api/notes';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const columns = 'id:note_id,title,body:content';
let clients;

function getClients() {
  if (!clients) {
    const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
    if (!SUPABASE_SECRET_KEY || SUPABASE_URL?.replace(/\/$/u, '') !== new URL(config.identityProvider.issuer).origin) {
      throw new Error('NOTES_UNAVAILABLE');
    }
    const database = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    clients = { database, verify: createLoginVerifier({ config, supabaseClient: database }) };
  }
  return clients;
}

function noteFields(body) {
  if (typeof body?.title !== 'string' || typeof body.body !== 'string') return null;
  const title = body.title.trim();
  const content = body.body.trim();
  if (!title || title.length > 120 || !content || content.length > 4000) return null;
  return { title, content };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const authorization = request.headers.authorization;
  if (!authorization) return response.status(401).json({ error: 'LOGIN_REQUIRED' });

  try {
    const { database, verify } = getClients();
    const actor = await verify(authorization);
    if (!actor) return response.status(401).json({ error: 'INVALID_LOGIN' });

    const url = new URL(request.url, 'https://notes.invalid');
    const pathId = url.pathname.startsWith(`${collection}/`) ? url.pathname.slice(collection.length + 1) : null;
    const id = pathId ?? request.query?.noteId ?? url.searchParams.get('noteId');
    if (id !== null && (typeof id !== 'string' || !uuid.test(id))) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }
    const allowed = id ? ['GET', 'PUT', 'DELETE'] : ['GET', 'POST'];
    if (!allowed.includes(request.method)) {
      response.setHeader('Allow', allowed.join(', '));
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }

    const table = database.from('vault_notes');
    const signal = AbortSignal.timeout(5000);
    if (!id && request.method === 'GET') {
      const { data, error } = await table.select(columns)
        .eq('owner_id', actor.userId).order('id').abortSignal(signal);
      if (error) throw error;
      return response.status(200).json(data);
    }

    if (request.method === 'POST') {
      const fields = noteFields(request.body);
      const newId = request.body?.id === undefined ? randomUUID() : request.body.id;
      if (!fields || typeof newId !== 'string' || !uuid.test(newId)) {
        return response.status(400).json({ error: 'INVALID_NOTE' });
      }
      const { data, error } = await table.insert({ ...fields, note_id: newId, owner_id: actor.userId })
        .select('id:note_id').single().abortSignal(signal);
      if (error?.code === '23505') return response.status(409).json({ error: 'NOTE_ALREADY_EXISTS' });
      if (error) throw error;
      return response.status(201).json(data);
    }

    let query;
    if (request.method === 'PUT') {
      const fields = noteFields(request.body);
      if (!fields) return response.status(400).json({ error: 'INVALID_NOTE' });
      if (Object.hasOwn(request.body, 'owner_id')) {
        return response.status(400).json({ error: 'OWNER_CHANGE_NOT_ALLOWED' });
      }
      query = table.update(fields).select(columns);
    } else if (request.method === 'DELETE') {
      query = table.delete().select('note_id');
    } else {
      query = table.select(columns);
    }
    const { data, error } = await query.eq('note_id', id).eq('owner_id', actor.userId)
      .maybeSingle().abortSignal(signal);
    if (error) throw error;
    if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
    if (request.method === 'DELETE') return response.status(204).end();
    return response.status(200).json(data);
  } catch {
    return response.status(503).json({ error: 'NOTES_UNAVAILABLE' });
  }
}
