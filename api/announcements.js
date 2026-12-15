import { getResourceClients } from '../src/resource-access.mjs';
import { isDeviceApproved } from '../src/device-approval.mjs';
import { announcementsPath } from '../src/decider.mjs';

const announcement = {
  id: 'class-practice-announcement',
  title: '방어전 실습 공지',
  body: '자료실에는 실습용 가상 메모를 사용하세요.',
};

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const url = new URL(request.url, 'https://announcements.invalid');
  if (url.pathname !== announcementsPath) return response.status(404).json({ error: 'RESOURCE_NOT_FOUND' });
  if (url.search) return response.status(400).json({ error: 'QUERY_NOT_ALLOWED' });
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'ANNOUNCEMENT_READ_ONLY' });
  }
  const authorization = request.headers.authorization;
  if (!authorization) return response.status(401).json({ error: 'LOGIN_REQUIRED' });
  try {
    const { database, verify } = getResourceClients();
    const actor = await verify(authorization);
    if (!actor) return response.status(401).json({ error: 'INVALID_LOGIN' });
    if (!await isDeviceApproved(database, actor, request)) {
      return response.status(403).json({ error: 'DEVICE_APPROVAL_REQUIRED' });
    }
    return response.status(200).json(announcement);
  } catch {
    return response.status(503).json({ error: 'ANNOUNCEMENTS_UNAVAILABLE' });
  }
}
