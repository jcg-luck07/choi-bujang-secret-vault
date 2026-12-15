const field = id => document.getElementById(id);
const refresh = field('refresh');
const status = field('status');
const results = field('results');

function render(report) {
  field('rules').textContent = report.rules.join(', ');
  const detection = report.results.filter(row => row.source === '서버 가상 탐지');
  field('detection').textContent = detection.map(row => `${row.request}: ${row.actual}`).join(' · ');
  field('revocation').textContent = report.revocation.state;
  field('recovery').textContent = `${report.recovery.baseline} · ${report.recovery.backupStatus}`;
  field('official').textContent = `${report.officialSuite.total}종 · ${report.officialSuite.state}`;
  results.replaceChildren(...report.results.map(result => {
    const row = document.createElement('tr');
    const values = [result.stage, result.request, result.expected, `${result.actual} · ${result.state}`,
      result.source, result.requestId, result.at];
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value ?? '—';
      row.append(cell);
    }
    return row;
  }));
  status.textContent = `기록 ${report.results.length}개를 불러왔습니다.`;
}

async function load() {
  refresh.disabled = true;
  status.textContent = '점검 결과를 불러오는 중입니다.';
  try {
    const response = await fetch('/api/recovery-room', { cache: 'no-store' });
    if (!response.ok) throw new Error('Recovery report unavailable');
    render(await response.json());
  } catch {
    results.replaceChildren();
    for (const id of ['rules', 'detection', 'revocation', 'recovery', 'official']) {
      field(id).textContent = '확인 실패';
    }
    status.textContent = '결과를 확인하지 못했습니다. 다시 점검을 눌러 주세요.';
  } finally {
    refresh.disabled = false;
  }
}

refresh.addEventListener('click', () => void load());
void load();
