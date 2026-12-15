import { randomUUID } from 'node:crypto';
import { getResourceClients } from '../src/resource-access.mjs';
import { deviceIdFrom, readDeviceApproval } from '../src/device-approval.mjs';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  const authorization = request.headers.authorization;
  if (!authorization) return response.status(401).json({ error: 'LOGIN_REQUIRED' });
  try {
    const { database, verify } = getResourceClients();
    const actor = await verify(authorization);
    if (!actor || actor.kind !== 'student' || !actor.sessionId) {
      return response.status(403).json({ error: 'DEVICE_SESSION_REQUIRED' });
    }
    const registered = await readDeviceApproval(database, actor, deviceIdFrom(request));
    if (registered || request.method === 'GET') {
      return response.status(200).json({ status: registered ?? 'not_requested' });
    }
    const deviceId = randomUUID();
    const { error } = await database.from('vault_device_approvals')
      .insert({ device_id: deviceId, owner_id: actor.userId, session_id: actor.sessionId })
      .abortSignal(AbortSignal.timeout(5000));
    if (error?.code === '23505') return response.status(409).json({ error: 'REQUEST_EXISTS' });
    if (error) throw error;
    return response.status(201).json({ status: 'pending', deviceId });
  } catch {
    return response.status(503).json({ error: 'DEVICE_APPROVAL_UNAVAILABLE' });
  }
}
