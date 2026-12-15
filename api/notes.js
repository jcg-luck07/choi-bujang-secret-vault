import { randomUUID } from 'node:crypto';
import { getResourceClients, noteUuid } from '../src/resource-access.mjs';
import { isDeviceApproved } from '../src/device-approval.mjs';
import { noteMethods, notePathId, notesPath } from '../src/decider.mjs';

const columns = 'id:note_id,title,body:content';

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
    const { database, verify } = getResourceClients();
    const actor = await verify(authorization);
    if (!actor) return response.status(401).json({ error: 'INVALID_LOGIN' });
    if (!await isDeviceApproved(database, actor, request)) {
      return response.status(403).json({ error: 'DEVICE_APPROVAL_REQUIRED' });
    }

    const url = new URL(request.url, 'https://notes.invalid');
    if (url.search) return response.status(400).json({ error: 'QUERY_NOT_ALLOWED' });
    const id = notePathId(url.pathname);
    if (url.pathname !== notesPath && (!id || !noteUuid.test(id))) {
      return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
    }
    const allowed = id ? noteMethods : ['GET', 'POST'];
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
      if (!fields || typeof newId !== 'string' || !noteUuid.test(newId)) {
        return response.status(400).json({ error: 'INVALID_NOTE' });
      }
      if (actor.kind === 'judge' && actor.identity === 'b') {
        const { data, error } = await database.rpc('stage10_create_judge_note', {
          target_id: newId, verified_owner: actor.userId, verified_run: actor.runId,
          note_title: fields.title, note_content: fields.content,
        }).abortSignal(signal);
        if (error?.code === '23505') return response.status(409).json({ error: 'NOTE_ALREADY_EXISTS' });
        if (error) throw error;
        return response.status(201).json({ id: data });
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
