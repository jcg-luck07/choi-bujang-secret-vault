import { randomUUID } from 'node:crypto';
import { decide, RULE_IDS } from './decider.mjs';
import { detect } from './detect.mjs';
import { fixtureRequests } from '../scripts/fixture-7.mjs';
import { publishableKey } from './supabase-public.mjs';

export async function collectRecoveryEvidence(config, readBackup) {
  const origin = new URL(config.publicAppUrl).origin;
  const directApi = new URL(config.originalApiUrl);
  directApi.searchParams.set('select', 'note_id');
  directApi.searchParams.set('limit', '1');

  const specifications = [
    [1, 'GET /data.json', 'HTTP 404', origin + '/data.json', {}, [404]],
    [2, 'GET /aleph.json', 'HTTP 200', origin + '/aleph.json', {}, [200]],
    [3, 'GET /api/notes (비로그인)', 'HTTP 401', origin + '/api/notes', {}, [401]],
    [5, 'GET 원본 Data API (비로그인)', 'HTTP 401 또는 403', directApi, { headers: { apikey: publishableKey } }, [401, 403]],
    [8, 'PUT /api/announcements', 'HTTP 405', origin + '/api/announcements', { method: 'PUT' }, [405]],
    [10, 'POST /api/restore (비로그인)', 'HTTP 401', origin + '/api/restore', { method: 'POST' }, [401]],
    [11, 'GET /manifest.webmanifest', 'HTTP 200', origin + '/manifest.webmanifest', {}, [200]],
    [11, 'POST /api/device-approval (비로그인)', 'HTTP 401', origin + '/api/device-approval', { method: 'POST' }, [401]],
  ];
  const results = await Promise.all(specifications.map(async ([stage, request, expected, url, options, statuses]) => {
    const requestId = randomUUID();
    const at = new Date().toISOString();
    try {
      const response = await fetch(url, {
        ...options,
        headers: { ...options.headers, 'x-byte-back-check-id': requestId },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      await response.body?.cancel();
      return { stage, request, expected, actual: `HTTP ${response.status}`, requestId, at,
        source: '공개 API', state: statuses.includes(response.status) ? '일치' : '불일치' };
    } catch {
      return { stage, request, expected, actual: '응답을 확인하지 못함', requestId, at,
        source: '공개 API', state: '확인 실패' };
    }
  }));

  results.push(notRun(4, '실제 A 계정의 자기 메모 읽기', 'HTTP 200'),
    notRun(4, '실제 B 계정의 다른 소유자 메모 읽기', 'HTTP 404'),
    notRun(9, '운영 엔진의 권한 회수 집행', '회수 결과 확인'),
    notRun(10, '실제 서비스에서 메모 복원 재실행', '복원 ID·소유자·해시 일치'));

  const { normal, suspicious } = fixtureRequests();
  const decisions = [
    [6, '등록 기기', normal, 'allow'],
    [6, '미등록 기기', { ...normal, deviceRegistered: false, requestId: randomUUID() }, 'deny'],
    [7, '복합 이상 접속', suspicious, 'step_up'],
    [7, '복합 이상 접속의 추가 확인 완료', {
      ...suspicious, requestId: randomUUID(), stepUp: { verified: true, authAgeSeconds: 60 },
    }, 'allow'],
    [8, '전체 메모 목록', { ...normal, requestId: randomUUID(), path: '/notes', route: 'GET /notes' }, 'deny'],
  ];
  for (const [stage, label, request, expected] of decisions) {
    const decision = await decide(request);
    results.push({ stage, request: label, expected, actual: decision.decision, requestId: decision.requestId,
      at: new Date().toISOString(), source: '서버 가상 판정', state: decision.decision === expected ? '일치' : '불일치' });
  }

  const subject = 'recovery_room_fixture';
  for (const [count, expected] of [[120, 'observe'], [121, 'propose_revocation']]) {
    const events = Array.from({ length: count }, (_, index) => ({
      at: new Date(Date.UTC(2026, 9, 1) + index * 1000).toISOString(),
      method: 'GET', identity: { sub: subject },
    }));
    const result = detect(events);
    results.push({ stage: 9, request: `가상 조회 ${count}건`, expected, actual: result.action,
      requestId: randomUUID(), at: new Date().toISOString(), source: '서버 가상 탐지',
      state: result.action === expected ? '일치' : '불일치' });
  }

  let backupStatus = '확인 실패';
  try {
    backupStatus = await readBackup() ? '실습 사본 1건 확인' : '실습 사본 없음';
  } catch {
    // Unavailable backup metadata is displayed as unverified.
  }
  return {
    rules: [...RULE_IDS],
    recovery: { baseline: '3efc33dd3d47', backupStatus, route: config.restoreRoute },
    revocation: { state: '미실행', source: '운영 ALEPH SDP 엔진' },
    officialSuite: { total: 41, executedHere: 0, state: '작전실에서 미실행' },
    results: results.sort((a, b) => a.stage - b.stage),
  };
}

function notRun(stage, request, expected) {
  return { stage, request, expected, actual: '미실행', requestId: null, at: null, source: '운영 환경', state: '미실행' };
}
