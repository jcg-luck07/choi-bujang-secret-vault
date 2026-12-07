import { projectUrl } from './auth-config.js';

const login = document.querySelector('#login');
const vault = document.querySelector('#vault');
const status = document.querySelector('#status');
const list = document.querySelector('#notes');
const editor = document.querySelector('#editor');
const save = document.querySelector('#save-note');
const cancel = document.querySelector('#cancel-edit');
const logout = document.querySelector('#logout');
const { auth } = window.supabase.createClient(projectUrl, 'auth-through-vercel', {
  global: { fetch: fetchAuth },
});
let session;
let editingId;
let loadVersion = 0;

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
  const headers = { Authorization: `Bearer ${session.access_token}` };
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(id ? `/api/notes/${encodeURIComponent(id)}` : '/api/notes', {
    method, headers, body: payload && JSON.stringify(payload), cache: 'no-store',
  });
  if (response.status === 401) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  if (response.status === 404) throw new Error('이 메모를 찾을 수 없습니다.');
  if (!response.ok) throw new Error('메모 요청을 처리하지 못했습니다.');
  return response.status === 204 ? null : response.json();
}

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
  vault.hidden = !session;
  if (previousUser !== session?.user.id || !session) {
    ++loadVersion;
    list.replaceChildren();
    resetEditor();
  }
  if (session) void loadNotes();
  else status.textContent = '가상 메모를 보려면 로그인하세요.';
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
