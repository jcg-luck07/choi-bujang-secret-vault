import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixtureRequests } from './fixture-7.mjs';

const root = resolve(import.meta.dirname, '..');
const version = '3efc33dd3d47f1fb6d1020b4f2e9bc8b733cc8c8';
const paths = ['src/decider.mjs', 'aleph.config.json', 'supabase/stage-4-rls.sql',
  'supabase/stage-5-revoke-data-api.sql'];
const hash = data => createHash('sha256').update(data).digest('hex');
const artifacts = join(root, 'artifacts');
await mkdir(artifacts, { recursive: true });
const exercise = await mkdtemp(join(artifacts, 'policy-restore-'));
const backup = join(exercise, 'backup');
const scratch = join(exercise, 'scratch');
const manifest = Object.fromEntries(paths.map(path => [
  path, hash(execFileSync('git', ['show', `${version}:${path}`], { cwd: root })),
]));

for (const path of paths) {
  const target = join(backup, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, execFileSync('git', ['show', `${version}:${path}`], { cwd: root }));
}
await writeFile(join(exercise, 'manifest.json'), JSON.stringify({ version, sha256: manifest }, null, 2));
const verified = new Map();
for (const [path, digest] of Object.entries(manifest)) {
  const bytes = await readFile(join(backup, path));
  assert.equal(hash(bytes), digest, `Backup verification failed: ${path}`);
  verified.set(path, bytes);
}

const policy = paths[0];
const target = join(scratch, policy);
await mkdir(dirname(target), { recursive: true });
const original = verified.get(policy).toString('utf8');
const damaged = original.replace("return decision(request, 'allow', 'approved', 'resource_zone');",
  "return decision(request, 'deny', 'route_not_allowed', 'resource_zone');");
assert.notEqual(damaged, original);
console.log(`안전 버전 ${version.slice(0, 12)} · SHA-256 검증 파일 ${verified.size}개`);
console.log('변경 범위 · 분리된 사본의 정상 요청 결과만 allow → deny');
await writeFile(target, damaged);
const { normal } = fixtureRequests();
assert.equal((await (await import(pathToFileURL(target).href)).decide(normal)).decision, 'deny');

await writeFile(target, verified.get(policy));
assert.equal(hash(await readFile(target)), manifest[policy]);
const { decide } = await import(`${pathToFileURL(target).href}?restored`);
assert.equal((await decide(normal)).decision, 'allow');
assert.equal((await decide({ ...normal, route: 'GET /notes', path: '/notes' })).decision, 'deny');
assert.equal((await decide({ ...normal, deviceRegistered: false })).decision, 'deny');
console.log('복구 후 · 정상 단건 허용, 목록과 미등록 기기 거부');
