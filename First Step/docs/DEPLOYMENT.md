# 배포와 운영

## DB 적용 순서

기존 마이그레이션은 저장소에 남아 있습니다. 아래 추가 SQL 4개는 채팅으로 별도 전달하며 main에는 포함하지 않습니다. SQL Editor에서 번호 순서대로 적용합니다. 이미 적용한 파일은 다시 실행하지 않습니다.

1. 기존 `202610130001`~`202610280002`
2. `01_atomic_mission_rewards.sql`: 정원과 완료 메타데이터를 같은 트랜잭션에서 저장. 이전 4개 인자 RPC 호출도 기본값으로 지원.
3. `02_consent_and_retention.sql`: 동의 이력 변경 금지, 탈퇴자 6개월 분리 보관과 파기 함수.
4. `03_photo_quota.sql`: 로그인 사용자별 분당 10회·한국 날짜 기준 하루 100회 인증 예약. 카운터는 DB에서 잠가 API 재시작·여러 서버에서도 유지.

앱을 먼저 배포하면 새로운 RPC 인자를 처리할 수 없으므로 DB를 먼저 적용합니다. 코드 작업은 실제 프로젝트에 SQL을 실행하지 않습니다.

## Supabase Edge Functions에 사진 API 배포

이전 SQL 01~04를 이미 적용했다면 다시 실행하지 않습니다. Node.js 24 이상이 필요하며 Docker는 필요하지 않습니다. 앱 폴더에서 다음을 실행합니다.

```powershell
npx supabase@3.0.0 login
npm run deploy:api
```

첫 명령은 브라우저에서 본인 Supabase 계정으로 로그인하는 일회성 작업입니다. 인증 코드나 액세스 토큰, AI 키를 채팅에 보내지 않습니다.

두 번째 명령은 기존 `.env.local`의 Supabase 프로젝트와 AI 설정을 읽습니다. 전체 파일을 업로드하지 않고 `AI_API_KEY`, `AI_PROVIDER`, `AI_VISION_MODEL`, `APP_ALLOWED_ORIGINS` 네 가지를 Supabase Secrets에 저장합니다. service-role 키는 필요하지 않습니다. 비밀 설정을 전달하는 임시 파일은 작업 후 삭제합니다. 배포에는 Supabase CLI 3.0.0과 `--use-api`를 사용합니다.

배포 후 `/health` 응답과 비로그인 사진 요청의 401 차단을 검사합니다. 실제 AI는 호출하지 않습니다. 두 검사에 성공하면 로컬 `.env.local`의 `VITE_API_BASE_URL`만 해당 함수 주소로 설정합니다. `npm run dev`를 재시작하면 온라인 API를 사용합니다. 설정만 먼저 검사하려면 `npm run deploy:api -- --check`를 사용합니다. 이 모드는 네트워크 요청과 파일 변경이 없습니다.

기본 허용 Origin은 PC 개발 주소 `http://localhost:5173`, `http://127.0.0.1:5173`과 앱 주소 `http://localhost`, `https://localhost`, `capacitor://localhost`입니다. 다른 포트·웹 주소는 `.env.local`의 `APP_ALLOWED_ORIGINS`에 추가한 뒤 다시 배포합니다. `*`는 허용하지 않습니다.

함수의 게이트웨이 JWT 검사는 끄고(`verify_jwt = false`), 사진 처리 경로가 `auth.getUser(token)`으로 실제 사용자를 확인합니다. 현재 약관 3종 동의와 DB 사용량 예약에 성공해야 AI를 호출합니다. DB 제한을 확인할 수 없으면 AI를 호출하지 않습니다. `/health`, 제공업체 이름 조회, CORS 사전 요청만 공개합니다. 인스턴스별 동시 요청 제한과 별개로, DB 사용 한도는 여러 인스턴스에서 공유합니다.

함수 소스는 `supabase/functions/first-step-api/index.ts`입니다. AI 판정·미션·약관 버전은 `_shared`에서 PC API와 공유합니다. `.env.local`을 APK나 Git에 포함하지 않습니다. 배포된 API를 사용하는 앱에도 `VITE_` 공개 설정만 포함합니다. APK 빌드는 별도 작업입니다.

Supabase 무료 요금제의 함수 사용량 안에서 시작할 수 있지만, AI 제공업체의 사진 분석 비용은 별도입니다. 제공업체 계정에 예산 한도를 설정합니다.

공식 문서: [배포](https://supabase.com/docs/guides/functions/deploy), [비밀 설정](https://supabase.com/docs/guides/functions/secrets), [함수 인증](https://supabase.com/docs/guides/functions/auth).

## 별도 Node API 서버

`npm ci` 후 `npm run start:api`를 실행합니다. 서버 환경에 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `OPENROUTER_API_KEY` 또는 `OPENAI_API_KEY`를 설정합니다. 개발에서는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`도 읽습니다. service-role 키는 사진 API에 필요하지 않습니다.

외부 호스팅에서는 `HOST=0.0.0.0`과 `PORT`를 지정하고 HTTPS 프록시 뒤에 둡니다. `APP_ALLOWED_ORIGINS`에는 앱의 실제 Origin을 쉼표로 구분해 정확하게 등록합니다. 예: `capacitor://localhost,https://app.example.com`. 와일드카드는 사용하지 않습니다.

클라이언트 빌드 때 `VITE_API_BASE_URL=https://api.example.com`을 지정합니다. 비어 있으면 같은 Origin의 `/api`를 사용합니다. Vite 빌드 결과만 정적 배포해서는 서버 API가 만들어지지 않습니다.

API는 Supabase가 검증한 로그인과 현재 문서 동의 이력을 확인한 뒤 사진을 처리합니다. 사용자별 동시 요청은 1개, 서버별 동시 처리량은 4개로 제한합니다. 잘못된 이미지는 AI에 보내지 않습니다. DB 제한 외에도 AI 제공업체 계정의 전체 예산 한도를 운영자가 설정해야 합니다.

## 탈퇴 후 6개월 보관

탈퇴는 `rezonance@kaist.ac.kr`로 접수하고 운영자가 계정 소유자를 확인합니다. 본인 확인을 마친 요청에 한해서 관리자 권한으로 아래 함수를 실행합니다.

```sql
select public.archive_and_delete_account('확인한 계정 UUID'::uuid);
```

이 함수는 이메일·프로필·꽃·정원·완료·동의 정보를 `private.withdrawn_accounts`로 분리하고 활성 인증 계정을 삭제합니다. 비밀번호·인증 토큰은 보관하지 않습니다. 일반 사용자와 anon은 이 함수와 보관 자료에 접근할 수 없습니다.

별도 전달한 `04_retention_schedule.sql`을 한 번 적용해 만료 자료의 일일 파기를 예약하고, Supabase Cron에서 작업이 활성화됐는지 확인합니다. 예약 없이 함수 파일만 적용하면 자동 파기가 실행되지 않습니다. 작업 실패와 `expires_at`을 정기적으로 확인합니다. 운영 프로젝트의 백업·PITR 보유기간도 별도로 점검하고 정책과 맞춥니다.

기기에만 저장한 사진·메모는 서버에서 원격 삭제할 수 없습니다. 이용자에게 기기 데이터 관리 또는 브라우저·앱 데이터 삭제 방법을 안내합니다.

## 배포 후 확인

테스트 계정으로 새 문서 동의 → 첫 꽃 획득 → 미션 완료 → 새로고침 → 재로그인을 확인합니다. 비로그인 인증 요청이 401인지, 과도한 요청이 429인지 확인합니다. 운영 계정이나 실제 사진을 자동 테스트에 사용하지 않습니다.

## 별도 SQL의 자동 검사

추가 SQL 01~03이 있는 폴더를 FIRST_STEP_SQL_DIR 환경 변수에 지정하고 npm test를 실행합니다. 경로를 지정하면 세 추가 SQL 검사가 모두 실행되며, 파일 누락이나 실행 오류는 실패로 처리합니다. 경로가 없으면 기존 마이그레이션 검사는 실행하고 세 추가 SQL 검사만 명시적으로 건너뜁니다. 운영 DB를 호출하지 않습니다.
