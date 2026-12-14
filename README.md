# BYTE BACK 방어전 · 9단계 자료실

1단계에서 공개했던 가상 메모는 2단계에 Supabase로 옮겼고, 3단계에서 Supabase Auth 로그인과 서버 인증을 연결했습니다. 4단계에서는 자기 메모만 다룰 수 있도록 제한했습니다. 5단계는 메모 테이블의 직접 Data API 권한을 회수해 브라우저의 모든 메모 요청을 Vercel 함수로 모읍니다.

## 9단계 조회 폭주 탐지

`npm run detect:test`를 실행합니다. 같은 가명 사용자의 `GET` 요청이 어느 10분 구간에서든 121건 이상이면 `burst_read`로 권한 회수를 제안합니다. 정확히 120건이거나 다른 사람의 조회를 합쳐야 121건이 되는 경우, 10분보다 넓게 흩어진 조회는 관찰 상태로 둡니다. 사건 시각, 요청 종류, 가명 사용자 ID만 사용합니다.

이 명령은 [가상 사건 계약](docs/DETECT_EVENTS.md)에 따른 로컬 시험입니다. 운영 반 엔진의 사건 전달과 회수 집행은 연결하거나 시험하지 않았습니다.

## 8단계 자원 구역 확인

반 엔진 판정기는 `notes` 서비스의 `GET`·`PUT`·`DELETE /api/notes/:id`와 `announcements` 서비스의 `GET /api/announcements`를 허용합니다. 심판의 가상 메모 경로 `/notes/:id`도 같은 규칙으로 판정합니다. 메모 전체 목록, 공지 쓰기, 강사 자료, 알 수 없는 경로와 쿼리로 기능을 선택하는 요청은 거부합니다. 판정기는 메모 ID를 한 경로 구간으로 검사하며, 실제 메모 API는 Supabase UUID를 사용합니다.

메모 API는 토큰으로 확인한 사용자 ID와 DB의 소유자를 대조합니다. 기존 화면의 메모 목록과 추가 요청은 사용자 본인의 자료에 한해 계속 동작합니다. 공지 API는 로그인한 사용자에게 가상 반 공지를 읽기 전용으로 제공합니다. 강사 권한이 검증되는 관리 경로가 마련되기 전까지 공지 쓰기는 허용하지 않습니다.

## 7단계 추가 본인 확인

판정기는 엔진이 전달한 `judge_fixture`에서만 복합 이상 접속을 판단합니다. 0~5시, 낯선 네트워크, 최근 5분 내 활동 20건 이상을 나타내는 `risk_signal`이 함께 있으면 `step_up`을 요청합니다. 이 수치는 가상 점검 기준입니다. 위치만으로 접속을 막지 않으며, 브라우저 헤더나 출처를 알 수 없는 신호는 판단에 사용하지 않습니다.

`npm run decider:test`와 `npm run fixture:7`로 정상 허용, 미등록 거부, 복합 이상 접속의 추가 확인 요청을 점검합니다. 엔진이 검증한 재인증 신호가 제공된 가상 요청은 다시 판단합니다. 실제 접속에서는 위치·네트워크 신호가 제공되지 않으며, 반 엔진에서 재로그인 전 자료 차단과 새 로그인 뒤의 허용은 실측하지 않았습니다.

## 6단계 기기 등록 확인

반 엔진이 신원과 경로를 확인한 뒤 전달하는 요청에서 `subjectId`는 가명 사용자 ID이고, `deviceRegistered`는 기기가 등록됐는지를 나타냅니다. 판정기는 등록 값이 정확히 `true`인 요청을 허용하고, 미등록이거나 값이 없으면 `device_not_registered`로 거부합니다. 요청 필드와 응답 형식은 [판정기 계약](docs/DECIDER_REQUEST.md)을 따릅니다.

1. `npm run decider:test`를 실행합니다. 등록된 기기의 정상 요청은 `allow`, 미등록 기기의 가상 요청은 `deny`와 `device_not_registered`가 예상 결과입니다.
2. 등록한 기기로 반 엔진이 연결된 자료실을 열어 정상 접속되는지 확인합니다. 로컬 명령의 결과는 가상 요청 점검이며, 반 엔진의 실제 기기 등록과 심판 판정은 별도로 확인합니다.

## 실행과 배포

1. 학습용 Supabase에서 [3단계 SQL](supabase/stage-3-notes.sql)을 적용합니다. 기존 메모의 정렬 순서를 유지한 채 공개 API용 UUID 열을 추가합니다. RLS와 일반 역할의 직접 읽기 제한을 유지합니다.
2. Supabase Authentication의 Users에서 실습용 A/B 계정을 만듭니다. 비밀번호는 공식 입력란에만 넣습니다. 로컬 작업 폴더의 `supabase/stage-4-owners.sql`에서 A/B 이메일을 확인한 뒤 SQL Editor에서 실행합니다. 이 파일은 가상 메모 문구를 포함하므로 Git에서 제외합니다. SQL은 기존 가상 메모 네 건을 A에게 연결하고 B의 가상 메모 한 건을 추가합니다.
3. [4단계 RLS SQL](supabase/stage-4-rls.sql)을 적용한 DB에서 [5단계 권한 회수 SQL](supabase/stage-5-revoke-data-api.sql)을 검토한 뒤 SQL Editor에서 실행합니다. 출력에서 `anon`과 `authenticated`의 메모 테이블 권한이 모두 없고, 서버 역할에 SELECT·INSERT·UPDATE·DELETE가 남는지 적용 전후를 비교합니다.
4. Vercel 서버에는 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 설정합니다. 공식 Supabase SDK의 로그인·갱신·로그아웃 요청은 `/api/auth`를 거칩니다. Supabase 공개 키는 서버 Auth 호출에만 사용하고 화면 파일에서 제외합니다. 서버 전용 키는 Vercel의 비밀 설정에 보관합니다.
5. `npm ci` 후 `npm run build -- --local`로 정적 빌드를 확인합니다. Vercel 빌드는 `/aleph.json`을 만듭니다. 로그인과 API는 Vercel 배포에서 확인합니다.

## 요청 규격과 남은 과제

- `GET /api/notes`는 로그인 사용자의 메모만 배열로 돌려줍니다. 소유자 입력 전의 예전 메모는 DB에 보관되고 목록에서 숨겨집니다.
- `POST /api/notes`는 제목과 본문을 받아 메모를 추가하고 `{id}`를 돌려줍니다. 요청에 UUID를 넣을 수 있으며, 생략하면 서버가 생성합니다. `owner_id`는 서버가 토큰에서 확인한 사용자 ID를 사용합니다.
- `GET`, `PUT`, `DELETE /api/notes/:id`는 사용자가 소유한 UUID의 메모 한 건을 다룹니다. 상대 메모와 없는 메모에는 404를 반환합니다. 수정은 제목과 본문만 받습니다.
- 서버는 시작 틀의 `src/verify-login.mjs`로 토큰을 검사하고, 데이터를 읽거나 변경하는 쿼리에서 서버가 확인한 사용자 ID와 `owner_id`를 비교합니다. DB의 RLS 정책을 유지하고 `PUBLIC`, `anon`, `authenticated`의 직접 메모 권한을 회수합니다.
- `aleph.config.json`의 `originalApiUrl`은 쿼리가 없는 Supabase 메모 테이블 경로입니다. 브라우저의 메모 요청은 `/api/notes`만 사용합니다.
- 1단계 공개 커밋과 예전 배포에는 당시 자료가 남을 수 있습니다.

## 확인과 제출

시크릿 창에서 로그인 전에는 자료가 표시되지 않고, 비로그인 메모 API는 401과 JSON 오류를 반환해야 합니다. A와 B로 각각 로그인해 자기 메모만 표시되고 자기 메모 추가·수정·삭제가 되는지 확인합니다. 상대 메모 조회·변경은 거부되어야 합니다. 직접 Data API 자체 점검은 세션 없이 공개 키만 사용합니다. `/aleph.json`은 배포 커밋과 일치해야 하고, 첫 화면 응답에는 `X-Content-Type-Options: nosniff`가 있어야 합니다.

`npm run bundle`은 실제 배포로 보낸 자체 점검과 현재 커밋을 `artifacts/submission.json`에 기록합니다. `bundle-notes.json`과 제출 JSON은 커밋하지 않습니다. 심판 점수는 ALEPH의 9단계 카드에서 확인합니다.
