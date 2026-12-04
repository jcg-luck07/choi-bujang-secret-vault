# BYTE BACK 방어전 · 2단계 자료실

1단계는 화면과 `/data.json`에 가상 메모 네 건을 공개하는 시작 틀이었습니다. 2단계에서는 메모를 학습용 Supabase의 `public.vault_notes` 테이블로 옮기고, 화면에서 Vercel 서버 함수 `/api/notes`를 호출합니다. 메모는 모두 실습용입니다.

## 실행과 배포

1. 학습용 Supabase의 SQL Editor에서 `supabase/stage-2-notes.sql`을 실행합니다. 이 파일에는 가상 메모 본문이 있어 작업 폴더에만 둡니다. `owner_id`는 외래 키 없는 UUID 열이며 RLS가 켜집니다. `anon`과 `authenticated`는 테이블을 직접 읽을 권한이 없습니다.
2. Vercel 프로젝트의 서버 환경변수에 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 등록하고 배포합니다. 실제 키, 토큰, 학생 자료는 Git과 브라우저 파일, 로그, 제출 묶음에 넣지 않습니다.
3. `npm run build -- --local`로 정적 파일 빌드를 확인합니다. Vercel 빌드는 시스템 환경변수에서 저장소·커밋·주소를 읽어 `public/aleph.json`을 생성합니다. 화면에서 네 카드를 읽는 동작은 Supabase와 연결된 Vercel 배포에서 확인합니다.

## 배포와 공개 범위 확인

- 최신 Git 커밋에서 로컬 SQL의 메모 본문 네 문장을 하나씩 `git grep -l -F -e "메모 본문" HEAD -- .`로 찾습니다. 성공 조건은 검색된 파일이 없고, GitHub에서 최신 커밋을 열어도 본문이 보이지 않는 것입니다.
- Vercel 시크릿 창에서 `/`의 소스와 브라우저가 불러온 정적 응답을 같은 네 문장으로 검색합니다. `/data.json`은 404 또는 메모 0건이어야 하고, `/aleph.json`의 단계와 커밋은 배포와 일치해야 합니다. 첫 화면 응답에서 `X-Content-Type-Options: nosniff`를 확인합니다.
- 화면에 카드 네 건이 보이고 비로그인 `GET /api/notes`에서도 메모가 열립니다. 이 함수는 2단계에서 공개 상태입니다. 실제 자료를 넣기 전에 다음 단계에서 API 접근을 제한해야 합니다.
- 옛 공개 커밋과 이전 Vercel 배포 주소에 메모가 남을 수 있으므로 과거 노출은 해소되지 않았습니다.

## 제출과 다음 단계

`npm run bundle`은 현재 커밋과 실제 배포 응답을 확인해 `artifacts/submission.json`을 생성합니다. 작업 기록인 `bundle-notes.json`과 제출 JSON은 Git에 넣지 않습니다. 실행 결과는 직접 요청을 보낸 자체 점검이며, 심판 판정은 포털에서 확인합니다.

[AGENTS.md](AGENTS.md)의 제작 규칙을 따릅니다. 이후 로그인, 허용 경로, 원본 API 주소와 정책 규칙은 해당 단계의 계약에 맞춰 추가합니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 운영 심판의 결과가 아닙니다.
