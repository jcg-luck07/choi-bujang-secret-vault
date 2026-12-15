import { noteUuid } from './resource-access.mjs';

export function deviceIdFrom(request) {
  const value = request.headers['x-vault-device'];
  return typeof value === 'string' && noteUuid.test(value) ? value : null;
}

export async function readDeviceApproval(database, actor, deviceId) {
  if (actor.kind !== 'student' || !actor.sessionId || !deviceId) return null;
  const { data, error } = await database.from('vault_device_approvals').select('status')
    .eq('owner_id', actor.userId).eq('session_id', actor.sessionId).eq('device_id', deviceId)
    .maybeSingle().abortSignal(AbortSignal.timeout(5000));
  if (error) throw error;
  return data?.status ?? null;
}

export async function isDeviceApproved(database, actor, request) {
  // Verified judge identities remain confined to their existing test resources.
  return actor.kind === 'judge'
    || await readDeviceApproval(database, actor, deviceIdFrom(request)) === 'approved';
}
