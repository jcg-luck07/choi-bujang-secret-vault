# BYTE BACK 방어전 · 3단계 자료실

1단계는 가상 메모를 화면과 `/data.json`에 공개했습니다. 2단계는 메모를 Supabase로 옮기고 공개 서버 API로 읽었습니다. 3단계는 Supabase Auth 로그인과 서버 인증을 적용하고, 로그인한 사용자가 메모를 추가·수정·삭제하는 기능을 제공합니다.

## 실행과 배포

1. 학습용 Supabase에서 [3단계 SQL](supabase/stage-3-notes.sql)을 적용합니다. 기존 메모의 정렬 순서를 유지한 채 공개 API용 UUID 열을 추가합니다. RLS와 일반 역할의 직접 읽기 제한을 유지합니다.
2. Supabase Authentication의 Users에서 실습용 계정을 만들고 Email 공급자를 사용합니다. 비밀번호는 공식 입력란에만 넣습니다.
3. Vercel 서버에는 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 설정합니다. 브라우저는 공개용 Project URL과 publishable key로 공식 Supabase SDK를 호출합니다. 서버 전용 키는 브라우저, Git, 로그, 제출 묶음에 넣지 않습니다.
4. `npm ci` 후 `npm run build -- --local`로 정적 빌드를 확인합니다. Vercel 빌드는 `/aleph.json`을 만듭니다. 로그인과 API는 Vercel 배포에서 확인합니다.

## 요청 규격과 남은 과제

- `GET /api/notes`는 로그인 사용자의 메모와 기존 공용 실습 메모를 배열로 돌려줍니다.
- `POST /api/notes`는 제목과 본문을 받아 메모를 추가하고 `{id}`를 돌려줍니다. 요청에 UUID를 넣을 수 있으며, 생략하면 서버가 생성합니다. `owner_id`는 서버가 토큰에서 확인한 사용자 ID를 사용합니다.
- `GET`, `PUT`, `DELETE /api/notes/:id`는 UUID로 메모 한 건을 다룹니다. 삭제한 메모를 다시 조회하면 404입니다.
- 서버는 시작 틀의 `src/verify-login.mjs`로 토큰을 검사합니다. 3단계에서는 로그인한 사람의 개별 메모 요청을 소유자로 제한하지 않습니다. 소유자 검사는 4단계에서 적용합니다.
- 1단계 공개 커밋과 예전 배포에는 당시 자료가 남을 수 있습니다.

## 확인과 제출

시크릿 창에서 로그인 전에는 자료가 표시되지 않고, 비로그인 메모 API는 401과 JSON 오류를 반환해야 합니다. 실습 계정으로 로그인해 메모를 추가·수정·삭제한 뒤 로그아웃을 확인합니다. `/data.json`에 메모가 없고 `/aleph.json`은 배포 커밋과 일치해야 합니다. 첫 화면 응답에는 `X-Content-Type-Options: nosniff`가 있어야 합니다.

`npm run bundle`은 실제 배포로 보낸 자체 점검과 현재 커밋을 `artifacts/submission.json`에 기록합니다. `bundle-notes.json`과 제출 JSON은 커밋하지 않습니다. 심판 점수는 ALEPH의 3단계 카드에서 확인합니다.
