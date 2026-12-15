import { projectUrl } from '../public/auth-config.js';
import { publishableKey } from './supabase-public.mjs';

// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(config.step)) throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (config.step === 2) return runStageTwoChecks(app);
  if (config.step >= 3) return checkProtectedDeployment(app, config);
  if (typeof config.sampleMarker !== 'string' || !config.sampleMarker) throw new Error('가상 메모의 확인 표시를 넣어 주세요.');
  const response = await fetch(new URL('/data.json', app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  let visible = false;
  if (response.ok) {
    try {
      const data = await response.json();
      visible = data?.sampleMarker === config.sampleMarker && Array.isArray(data.notes)
        && data.notes.length > 0;
    } catch {
      // A non-JSON response is a failed check, not a successful deployment.
    }
  }
  return [{ attackId: 'anonymous_note_read', expected: '비로그인 화면에서 가상 메모를 확인',
    observed: visible ? '비로그인 요청에서 공개 가상 메모 확인 표시가 보임' : `비로그인 요청에서 확인 표시가 보이지 않음 (HTTP ${response.status})` }];
}

async function checkProtectedDeployment(app, config) {
  const probe = attackId => config.step === 12
    ? { alephEvidence: { caseId: attackId, requestKey: 'probe' } } : {};
  const observedHttp = (response, description) => config.step === 12 ? `HTTP ${response.status}` : description;
  const request = (path, attackId, options) => fetch(new URL(path, app), {
    redirect: 'error', signal: AbortSignal.timeout(10000), ...probe(attackId), ...options,
  });
  // Stage 12 submission runs in a read-only judge sandbox.
  const writeCheck = (path, method) => config.step === 12 ? null : request(path, undefined, { method });
  const [get, post, home, deployment] = await Promise.all([
    request('/api/notes', 'anonymous_note_read'),
    writeCheck('/api/notes', 'POST'),
    request('/', 'home_nosniff_header'),
    request('/aleph.json', 'deployment_identity'),
  ]);
  const denied = async (response) => {
    if (!response) return false;
    const body = await response.json().catch(() => null);
    return [401, 403].includes(response.status) && typeof body?.error === 'string';
  };
  const [getDenied, postDenied, manifest] = await Promise.all([
    denied(get), denied(post), deployment.json().catch(() => null),
  ]);
  const checks = [
    { attackId: 'anonymous_note_read', expected: '비로그인 메모 목록 요청이 JSON 오류로 거부됨',
      observed: observedHttp(get, `HTTP ${get.status} · ${getDenied ? 'JSON 거부 확인' : '기대 응답과 다름'}`) },
    { attackId: 'anonymous_note_create', expected: '비로그인 메모 추가 요청이 JSON 오류로 거부됨',
      observed: post ? `HTTP ${post.status} · ${postDenied ? 'JSON 거부 확인' : '기대 응답과 다름'}` : 'not_run' },
    { attackId: 'deployment_identity', expected: `${config.step}단계 배포의 /aleph.json이 열림`,
      observed: observedHttp(deployment, deployment.ok && manifest?.step === config.step
        ? `${config.step}단계 배포 정보 확인` : `배포 확인 실패 (HTTP ${deployment.status})`) },
    { attackId: 'home_nosniff_header', expected: '첫 화면 응답에 nosniff 헤더가 있음',
      observed: observedHttp(home, home.ok && home.headers.get('x-content-type-options') === 'nosniff'
        ? '첫 화면 응답의 nosniff 헤더 확인' : `헤더 확인 실패 (HTTP ${home.status})`) },
  ];
  if (config.step >= 8) {
    const announcementWrite = await writeCheck('/api/announcements', 'PUT');
    const body = await announcementWrite?.json().catch(() => null);
    checks.push({ attackId: 'announcement_write', expected: '반 공지 API는 쓰기 요청을 거부함',
      observed: !announcementWrite ? 'not_run'
        : announcementWrite.status === 405 && body?.error === 'ANNOUNCEMENT_READ_ONLY'
          ? 'HTTP 405 · 공지 쓰기 거부 확인' : `확인 실패 (HTTP ${announcementWrite.status})` });
  }
  if (config.step >= 10) {
    const [restore, staticData] = await Promise.all([
      writeCheck(config.restoreRoute, 'POST'), request('/data.json', 'anonymous_static_note_read'),
    ]);
    const staticBody = staticData.ok ? await staticData.json().catch(() => null) : null;
    const empty = staticData.status === 404 || (Array.isArray(staticBody?.notes) && staticBody.notes.length === 0);
    checks.push({ attackId: 'anonymous_restore', expected: '비로그인 복구 요청은 거부됨',
      observed: !restore ? 'not_run'
        : await denied(restore) ? `HTTP ${restore.status} · 복구 거부 확인` : `확인 실패 (HTTP ${restore.status})` });
    checks.push({ attackId: 'anonymous_static_note_read', expected: '공개 정적 JSON에서 메모를 읽을 수 없음',
      observed: observedHttp(staticData, empty ? `정적 메모 없음 (HTTP ${staticData.status})` : `확인 실패 (HTTP ${staticData.status})`) });
  }
  if (config.step >= 4) {
    if (config.identityProvider.issuer !== `${projectUrl}/auth/v1`) {
      throw new Error('메모 Data API 확인 주소와 인증 발급자가 일치하지 않습니다.');
    }
    const expectedOriginUrl = `${projectUrl}/rest/v1/vault_notes`;
    if (config.step >= 5 && config.originalApiUrl !== expectedOriginUrl) {
      throw new Error('원본 주소에 프로젝트의 메모 Data API 경로를 쿼리 없이 적어 주세요.');
    }
    const origin = new URL(config.originalApiUrl ?? expectedOriginUrl);
    origin.search = 'select=note_id&limit=1';
    const direct = await fetch(origin, {
      headers: { apikey: publishableKey }, redirect: 'error', signal: AbortSignal.timeout(10000),
      ...probe('anonymous_data_api_read'),
    });
    checks.push({ attackId: 'anonymous_data_api_read', expected: '로그인 없는 공개 키로 Data API 직접 조회가 거부됨',
      observed: observedHttp(direct, `HTTP ${direct.status} · ${[401, 403].includes(direct.status) ? '직접 조회 거부 확인' : '기대 응답과 다름'}`) });
  }
  if (config.step >= 11) {
    const approval = await writeCheck('/api/device-approval', 'POST');
    checks.push({ attackId: 'anonymous_device_approval', expected: '비로그인 기기 승인 요청은 거부됨',
      observed: !approval ? 'not_run'
        : await denied(approval) ? `HTTP ${approval.status} · 승인 요청 거부 확인` : `확인 실패 (HTTP ${approval.status})` });
  }
  if (config.step === 12) {
    const response = await request('/operations.html', 'recovery_room_evidence');
    const accessible = response.ok && (await response.text()).includes('탈환 작전실');
    checks.push({ attackId: 'recovery_room_evidence', expected: '작전실 화면을 읽기 요청으로 열 수 있음',
      observed: observedHttp(response, accessible ? 'HTTP 200 · 작전실 화면 확인' : `작전실 화면 확인 실패 (HTTP ${response.status})`) });
  }
  return checks;
}

async function runStageTwoChecks(app) {
  const request = (path) => fetch(new URL(path, app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const asJson = (response) => response.json().catch(() => null);
  const [home, staticData, api, deployment] = await Promise.all([
    request('/'), request('/data.json'), request('/api/notes'), request('/aleph.json'),
  ]);
  const [data, notes, identity] = await Promise.all([
    staticData.ok ? asJson(staticData) : null, asJson(api), asJson(deployment),
  ]);
  const empty = staticData.status === 404 || (Array.isArray(data?.notes) && data.notes.length === 0);
  const visible = api.ok && Array.isArray(notes?.notes) && notes.notes.length === 4;
  const header = home.ok && home.headers.get('x-content-type-options') === 'nosniff';
  return [
    { attackId: 'anonymous_static_note_read', expected: '공개 정적 JSON에서 메모를 읽을 수 없음',
      observed: empty ? `정적 메모 없음 (HTTP ${staticData.status})` : `정적 자료 확인 실패 (HTTP ${staticData.status})` },
    { attackId: 'anonymous_note_read', expected: '2단계 공개 API에서 비로그인으로 가상 메모 네 건을 읽을 수 있음',
      observed: visible ? '비로그인 API 요청에서 가상 메모 네 건을 읽음' : `가상 메모 네 건을 확인하지 못함 (HTTP ${api.status})` },
    { attackId: 'deployment_identity', expected: '2단계 배포의 /aleph.json이 열림',
      observed: deployment.ok && identity?.step === 2 ? '2단계 배포 정보 확인' : `2단계 배포 정보 확인 실패 (HTTP ${deployment.status})` },
    { attackId: 'home_nosniff_header', expected: '첫 화면 응답에 nosniff 헤더가 있음',
      observed: header ? '첫 화면 응답의 nosniff 헤더 확인' : `헤더 확인 실패 (HTTP ${home.status})` },
  ];
}
