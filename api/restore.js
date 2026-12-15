import config from '../aleph.config.json' with { type: 'json' };
import { getResourceClients, noteUuid } from '../src/resource-access.mjs';
import { isDeviceApproved } from '../src/device-approval.mjs';

export const practiceNoteId = 'bdc1bbe6-9bdd-4871-9af0-c716cba51961';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  const url = new URL(request.url, 'https://restore.invalid');
  if (url.pathname !== config.restoreRoute || url.search) {
    return response.status(404).json({ error: 'RESOURCE_NOT_FOUND' });
  }
  const authorization = request.headers.authorization;
  if (!authorization) return response.status(401).json({ error: 'LOGIN_REQUIRED' });
  try {
    const { database, verify } = getResourceClients();
    const actor = await verify(authorization);
    if (!actor) return response.status(401).json({ error: 'INVALID_LOGIN' });
    if (actor.kind === 'judge' && actor.identity !== 'b') {
      return response.status(403).json({ error: 'RESTORE_NOT_ALLOWED' });
    }
    if (!await isDeviceApproved(database, actor, request)) {
      return response.status(403).json({ error: 'DEVICE_APPROVAL_REQUIRED' });
    }

    const id = request.body?.id ?? request.body?.noteId ?? practiceNoteId;
    if (typeof id !== 'string' || !noteUuid.test(id)) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }
    const { data: digest, error } = await database.rpc('stage10_restore_note', {
      target_id: id, verified_owner: actor.userId, verified_run: actor.runId ?? null,
    }).abortSignal(AbortSignal.timeout(5000));
    if (error) throw error;
    if (!digest) return response.status(404).json({ error: 'VERIFIED_BACKUP_NOT_FOUND' });
    return response.status(200).json({ id, restored: true, contentSha256: digest });
  } catch {
    return response.status(503).json({ error: 'RESTORE_UNAVAILABLE' });
  }
}
