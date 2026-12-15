import config from '../aleph.config.json' with { type: 'json' };
import { getResourceClients } from '../src/resource-access.mjs';
import { collectRecoveryEvidence } from '../src/recovery-evidence.mjs';
import { practiceNoteId } from './restore.js';

async function readBackup() {
  const { database } = getResourceClients();
  const { count, error } = await database.from('stage10_note_backups')
    .select('note_id', { count: 'exact', head: true })
    .eq('note_id', practiceNoteId).is('judge_run_id', null).abortSignal(AbortSignal.timeout(5000));
  if (error) throw error;
  return count === 1;
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  try {
    return response.status(200).json(await collectRecoveryEvidence(config, readBackup));
  } catch {
    return response.status(503).json({ error: 'RECOVERY_EVIDENCE_UNAVAILABLE' });
  }
}
