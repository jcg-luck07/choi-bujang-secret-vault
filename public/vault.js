import { projectUrl } from './auth-config.js';

const login = document.querySelector('#login');
const vault = document.querySelector('#vault');
const status = document.querySelector('#status');
const list = document.querySelector('#notes');
const editor = document.querySelector('#editor');
const save = document.querySelector('#save-note');
const cancel = document.querySelector('#cancel-edit');
const logout = document.querySelector('#logout');
const approval = document.querySelector('#device-approval');
const deviceStatus = document.querySelector('#device-status');
const requestDevice = document.querySelector('#request-device');
const checkDevice = document.querySelector('#check-device');
const legacyStorageKey = `sb-${new URL(projectUrl).hostname.split('.')[0]}-auth-token`;
try {
  for (const suffix of ['', '-code-verifier', '-user']) localStorage.removeItem(legacyStorageKey + suffix);
} catch {
  // The new session lives in memory even when storage is unavailable.
}
const { auth } = window.supabase.createClient(projectUrl, 'auth-through-vercel', {
  global: { fetch: fetchAuth },
  auth: { persistSession: false, detectSessionInUrl: false },
});
let session;
let deviceId;
let approvalState;
let approvalVersion = 0;
let editingId;
let loadVersion = 0;

if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});

function fetchAuth(input, options) {
  const url = new URL(input);
  let action;
  if (url.origin === projectUrl && url.pathname === '/auth/v1/token') {
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') action = 'password';
    if (grant === 'refresh_token') action = 'refresh';
  }
  if (url.origin === projectUrl && url.pathname === '/auth/v1/logout'
      && url.searchParams.get('scope') === 'local') action = 'logout';
  if (!action || options?.method !== 'POST') throw new Error('Unsupported auth request');

  const headers = new Headers({ 'Content-Type': 'application/json' });
  const authorization = new Headers(options.headers).get('Authorization');
  if (action === 'logout' && authorization) headers.set('Authorization', authorization);
  return fetch(`/api/auth?action=${action}`, {
    method: 'POST', headers, body: options.body, signal: options.signal,
    redirect: 'error', cache: 'no-store',
  });
}

async function request(method = 'GET', id, payload) {
  if (!session || approvalState !== 'approved') throw new Error('기기 승인이 필요합니다.');
  const headers = { Authorization: `Bearer ${session.access_token}`, 'X-Vault-Device': deviceId };
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(id ? `/api/notes/${encodeURIComponent(id)}` : '/api/notes', {
    method, headers, body: payload && JSON.stringify(payload), cache: 'no-store',
  });
  if (response.status === 401) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  if (response.status === 403) {
    showDeviceState('pending');
    throw new Error('기기 승인 상태를 다시 확인해 주세요.');
  }
  if (response.status === 404) throw new Error('이 메모를 찾을 수 없습니다.');
  if (!response.ok) throw new Error('메모 요청을 처리하지 못했습니다.');
  return response.status === 204 ? null : response.json();
}

function showDeviceState(state) {
  approvalState = state;
  vault.hidden = state !== 'approved';
  requestDevice.hidden = state !== 'not_requested';
  deviceStatus.textContent = {
    not_requested: '이 기기의 승인을 요청할 수 있습니다.',
    pending: '승인 대기 중입니다. 승인 후 상태를 다시 확인하세요.',
    approved: '서버에서 이 접속의 기기 승인을 확인했습니다.',
    denied: '이 접속의 기기 승인이 거절됐습니다.',
    checking: '기기 승인 상태를 확인하는 중입니다.',
  }[state];
  if (vault.hidden) {
    ++loadVersion;
    list.replaceChildren();
    resetEditor();
  }
}

async function refreshApproval(method = 'GET') {
  if (!session) return;
  const version = ++approvalVersion;
  requestDevice.disabled = true;
  checkDevice.disabled = true;
  try {
    const headers = { Authorization: `Bearer ${session.access_token}` };
    if (deviceId) headers['X-Vault-Device'] = deviceId;
    const response = await fetch('/api/device-approval', { method, headers, cache: 'no-store' });
    const result = await response.json();
    if (version !== approvalVersion || !session) return;
    if (response.status === 409) {
      deviceStatus.textContent = '이미 요청이 있습니다. 다시 로그인한 뒤 새로 요청해 주세요.';
      return;
    }
    if (!response.ok || !['not_requested', 'pending', 'approved', 'denied'].includes(result.status)) {
      throw new Error('기기 승인 상태를 확인하지 못했습니다.');
    }
    if (method === 'POST' && result.status === 'pending' && typeof result.deviceId === 'string') {
      deviceId = result.deviceId;
    }
    showDeviceState(result.status);
    if (result.status === 'approved') void loadNotes();
  } catch (error) {
    if (version === approvalVersion && session) {
      showDeviceState(deviceId ? 'pending' : 'not_requested');
      deviceStatus.textContent = error.message;
    }
  } finally {
    if (version === approvalVersion) {
      requestDevice.disabled = false;
      checkDevice.disabled = false;
    }
  }
}

requestDevice.addEventListener('click', () => void refreshApproval('POST'));
checkDevice.addEventListener('click', () => void refreshApproval());

function resetEditor() {
  editingId = undefined;
  editor.reset();
  save.textContent = '메모 추가';
  cancel.hidden = true;
}

function noteCard(note) {
  const item = document.createElement('li');
  const title = document.createElement('strong');
  const body = document.createElement('span');
  const edit = document.createElement('button');
  const remove = document.createElement('button');
  title.textContent = note.title;
  body.textContent = note.body;
  edit.textContent = '수정';
  remove.textContent = '삭제';
  edit.addEventListener('click', async () => {
    try {
      const current = await request('GET', note.id);
      if (!session) return;
      editingId = current.id;
      editor.elements.title.value = current.title;
      editor.elements.body.value = current.body;
      save.textContent = '변경 저장';
      cancel.hidden = false;
      editor.elements.title.focus();
    } catch (error) { status.textContent = error.message; }
  });
  remove.addEventListener('click', async () => {
    if (!window.confirm('이 가상 메모를 삭제할까요?')) return;
    try {
      await request('DELETE', note.id);
      if (editingId === note.id) resetEditor();
      await loadNotes('메모를 삭제했습니다.');
    } catch (error) { status.textContent = error.message; }
  });
  item.append(title, body, edit, remove);
  return item;
}

async function loadNotes(message) {
  const version = ++loadVersion;
  try {
    const notes = await request();
    if (version !== loadVersion || !session) return;
    list.replaceChildren(...notes.map(noteCard));
    status.textContent = message ?? (notes.length
      ? `내 메모 ${notes.length}건을 불러왔습니다.`
      : '내 메모가 아직 없습니다.');
  } catch (error) {
    if (version === loadVersion && session) status.textContent = error.message;
  }
}

auth.onAuthStateChange((_event, next) => {
  const previousUser = session?.user.id;
  session = next;
  login.hidden = Boolean(session);
  approval.hidden = !session;
  logout.hidden = !session;
  if (previousUser !== session?.user.id || !session) {
    ++approvalVersion;
    deviceId = undefined;
    showDeviceState('checking');
  }
  if (!session) {
    status.textContent = '가상 메모를 보려면 로그인하세요.';
  } else if (approvalState === 'checking') {
    status.textContent = '';
    void refreshApproval();
  }
});

login.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { email, password } = Object.fromEntries(new FormData(login));
  status.textContent = '로그인하는 중입니다.';
  try {
    const { error } = await auth.signInWithPassword({ email, password });
    if (error) {
      status.textContent = error.code === 'invalid_credentials'
        ? '이메일 또는 비밀번호가 맞지 않습니다.'
        : `로그인 실패: ${error.message}`;
    }
  } catch {
    status.textContent = '로그인 서버에 연결할 수 없습니다.';
  } finally {
    login.elements.password.value = '';
  }
});

logout.addEventListener('click', async () => {
  const { error } = await auth.signOut({ scope: 'local' });
  if (error) status.textContent = '로그아웃에 실패했습니다. 다시 시도해 주세요.';
});

cancel.addEventListener('click', resetEditor);
editor.addEventListener('submit', async (event) => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(editor));
  const id = editingId;
  save.disabled = true;
  try {
    await request(id ? 'PUT' : 'POST', id, payload);
    resetEditor();
    await loadNotes(id ? '메모를 수정했습니다.' : '메모를 추가했습니다.');
  } catch (error) { status.textContent = error.message; }
  finally { save.disabled = false; }
});
