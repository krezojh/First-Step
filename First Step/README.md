# First Step

React + Vite로 만드는 모바일 중심 꽃 돌봄 앱입니다. 계정별 꽃·정원·미션 정보를 Supabase에 저장하고 오프라인 변경은 기기에 먼저 보관합니다. 웹 소스를 원본으로 유지하며 별도 Capacitor Android 래퍼에서 APK를 빌드할 수 있습니다. 생성된 Android 프로젝트는 로컬/CI에서 관리합니다.

## 현재 버전 (2026년 12월 1일)

[PR #27](https://github.com/krezojh/First-Step/pull/27)에서 criteria-rework와 응원 스티커·앱 진입 개선을 통합했습니다. 해당 PR의 Verify First Step 워크플로는 성공했습니다. 운영 DB/API 적용 및 최신 APK·실기기 검증은 별도 확인이 필요합니다.

## 실행

Node.js 24 이상에서 이 폴더를 열고 npm ci를 실행한 다음 .env.example을 .env.local로 복사해 설정하고 npm run dev로 시작합니다. 사진 인증에는 로그인과 현재 버전의 동의 이력이 필요합니다. AI 키에는 VITE_ 접두사를 붙이지 마세요.

## Android APK

기존 웹 실행과 별도로 `npm run android:setup` 후 `npm run android:apk`를 실행합니다. 자세한 환경 설정·앱 ID·알림·배포 조건은 [Android 빌드 안내](docs/ANDROID.md)를 참고하세요.

## 검증

- npm run lint
- npm test
- npm run build
- npx playwright install chromium
- npm run test:browser
- npm run test:soundscape
- npm run test:stickers (스티커 전용 로컬 브라우저 검사)

Windows의 설치된 Chrome은 FIRST_STEP_BROWSER_CHANNEL=chrome으로 선택합니다. 테스트는 실제 계정·AI 서비스를 사용하지 않습니다.

추가 SQL까지 검사하려면 FIRST_STEP_SQL_DIR을 별도로 전달받은 SQL 폴더 경로로 지정하고 npm test를 실행합니다. 미지정 시 기존 DB 검사는 유지하고 추가 SQL 검사 3개는 건너뛴 사실을 표시합니다.

## 응원 스티커 로컬 검증

`First Step/`에서 `npm ci` 후 `npm run dev:stickers`를 실행하고
[로컬 스티커 화면](http://127.0.0.1:5178)을 엽니다. Node.js 24 이상이 필요합니다.
이 서버는 `.env` 파일과 운영 Supabase를 사용하지 않습니다. 실제 꽃 화면과
스티커 SQL 함수를 메모리 내 PGlite DB에 연결합니다. 로그인은 테스트 계정으로 대체하며,
정원 조회·저장은 mock입니다. 미션 완료·사진 인증은 이 미리보기의 검증 범위가 아닙니다.

1. 꽃 화면 우측 상단 선물 아이콘을 눌러 닉네임을 등록합니다.
2. `새로운 정원 만나기`에서 친구를 등록하거나 `햇살친구`, `나비정원`을 검색합니다.
3. `랜덤 선물`로 친구를 고르고 스티커를 보냅니다. 하루 전송 한도는 5개입니다.
4. 등록 직후 테스트 친구에게 받은 스티커 2개가 `받은 마음`에 나타납니다.
5. `붙이기` → 배경 위치 선택 또는 방향 버튼 → `붙이기`로 저장합니다.
   다시 열면 `위치 수정`에서 이동하거나 `떼기`로 배경에서 제거할 수 있습니다.

새로고침해도 위치는 유지됩니다. 서버를 종료하고 다시 실행하면 DB와 하루 한도가 초기화됩니다.
브라우저에만 남은 정원 캐시와 충돌한다면 해당 로컬 주소의 사이트 데이터를 지웁니다.
DB는 이 프로세스에만 존재하며 다른 기기나 운영 계정과 동기화되지 않습니다.

스티커 브라우저 검사는 `npm run test:stickers`로 실행합니다. 설치된 Chrome을 기본 사용하고,
`FIRST_STEP_BROWSER_CHANNEL=msedge` 등으로 변경할 수 있습니다. 테스트 전용 5180 포트를 사용하며
기능 결과와 화면 캡처를 `test-results/stickers/`에 저장합니다. 외부 요청은 차단합니다.
`npm test`에는 실제 마이그레이션으로 닉네임·친구·전송 한도·재시도·수신자 권한·최대 30개 배치를
검사하는 스티커 DB 테스트가 포함됩니다. 운영 Supabase의 인증·PostgREST·다중 연결 동시성은
별도 테스트 프로젝트에서 확인해야 합니다. 이 명령들은 배포하거나 운영 DB를 변경하지 않습니다.

## 화면

- 앱 진입: 시작하기 화면 없이 인증·동의·환경 설문 상태를 자동 확인합니다. 실제 준비 중에만 공통 로딩 화면을 표시하며 150ms 이내 완료 시 생략합니다. 고정 3초 대기는 없습니다.
- 첫 꽃: 사진 중앙의 색을 기기 안에서 분석하여 씨앗을 얻습니다. 사진은 보관·전송하지 않습니다.
- 꽃: 모은 자원을 선택해 공급합니다. 물은 꽃을 누르거나 드래그하는 동안 공급됩니다. 선물 아이콘으로 친구에게 응원 스티커를 보내고 받은 스티커를 배경에 붙일 수 있습니다.
- 미션: 요소 뱃지에서 미션을 선택합니다. 사진·캡처 미션의 AI 판정은 재시도·불확실 결과를 다시 촬영하는 경로로 안내하고 반복 재시도 이후 자기 확인을 허용합니다. 다른 미션에는 타이머·메모 등의 방식이 사용됩니다.
- 기록: 완료 정보와 기기에 남은 인증 사진을 봅니다. 목록은 40개씩 펼치고 사진은 화면에 필요할 때만 읽습니다.
- 나: 내 꽃 정보에서 다른 꽃을 고릅니다. 환경 설정에 돌봄 알림·소리·큰 글씨(접근성)를 모았습니다. 정원 시간 수동 조절은 개발 빌드에서만 표시합니다. 돌봄 알림은 오후 2시 30분, 밤 10시, 밤 11시 30분에 하루 세 번 예약되며 하나의 전체 알림 스위치로 켜고 끕니다. 기본값은 꺼짐입니다. [Android 알림 연결 안내](docs/NOTIFICATIONS.md)를 참고하세요. 약관과 기기 내 사진·메모 삭제도 제공합니다.

성장은 씨앗·새싹·줄기·봉오리·반개·만개의 여섯 단계입니다. 단계 내 공급 진행률에 맞춰 그림이 달라지며 단계 전환 성장 시간도 반영합니다. 즉시 꽃 그림이 변하지 않는 일부 공급에는 색상별 조약돌이 생성됩니다(햇빛 노랑, 물 파랑, 공기 초록, 흙 회색). 조약돌 종류 기록은 계정별 기기 저장소를 사용합니다. 시연 단축키 W/L/R/G/1은 프로젝트 요청에 따라 유지하며 키보드 연결 기기에서도 동작합니다.

버튼·물·공기·흙·햇빛·꽃 성장 효과음은 `public/audio/effects/`의 WAV 6종을 재생합니다. 배경음악과 효과음 설정은 기기에 각각 저장하며, 효과음을 끄면 재생 중인 효과음도 멈춥니다. 음원 출처·파일 정보는 [오디오 안내](public/audio/README.md)를 참고하세요.

## 코드 위치

| 경로 | 역할 |
| --- | --- |
| src/main.jsx, src/Onboarding.jsx, src/LoadingScreen.jsx | 자동 진입·로그인·동의 버전 확인·설문·공통 로딩 |
| src/App.jsx, src/TabApp.jsx | 정원 입력과 화면 구성, 탭 연결 |
| src/components/ | 공통 모달, 필요한 사진만 읽는 뷰 |
| src/features/garden/ | 성장 그림 배치, 조약돌(GardenTraces.jsx, pebbles.js), Canvas 효과 |
| src/EncouragementStickers.jsx, src/stickers.css | 친구·스티커 선물·정원 배치 UI |
| shared/gardenRules.js, shared/missions.js | 단계·공급량·공급 진행률·조약돌 조건·꽃 종류·미션 정의 |
| shared/gardenReducer.js | 미션 보상과 시간 기준 자원 소진 |
| shared/gardenState.js | 계정별 저장 묶음, 재시도·충돌 처리 |
| shared/missionHistory.js | IndexedDB, 사진 Blob·메타데이터 분리 |
| shared/consents.js | 화면의 실제 약관과 버전, 동의 검증 |
| server/ | 사진 인증 API와 자동 테스트 |
| supabase/migrations/ | DB 변경 이력 |
| public/images/ | 앱에서 사용하는 WebP |
| design-assets/originals/ | 원본 PNG·이전 실험 그림. 웹 빌드 제외 |

## 배포

응원 스티커를 운영에서 사용하려면 `supabase/migrations/20261130193000_encouragement_stickers.sql`을 포함한 미적용 마이그레이션을 확인하고 적용해야 합니다. criteria-rework의 사진 인증 변경은 실제 API 배포 후 검증해야 합니다. 운영 DB나 API에 변경을 적용했다는 의미는 아닙니다.

기존 DB 변경에 이어 별도로 전달받은 추가 SQL 3개를 적용한 다음 앱과 API를 배포합니다. 추가 SQL과 파기 예약 SQL은 저장소에 포함하지 않습니다. [배포·운영 안내](docs/DEPLOYMENT.md), [저장 구조](PERSISTENCE.md), [약관 확인사항](docs/POLICIES.md)을 참고하세요. 코드 수정만으로 실제 Supabase 설정은 변경되지 않습니다.

별도 API 서버는 npm run start:api로 실행합니다. 모바일 앱·정적 웹에서는 VITE_API_BASE_URL을 해당 HTTPS 서버 주소로 지정합니다. Vite 개발 서버와 preview에도 같은 API가 연결됩니다.

Supabase Edge Functions를 사용하려면 일회성 `npx supabase@3.0.0 login` 후 `npm run deploy:api`를 실행합니다. 기존 설정에서 필요한 서버 비밀 설정만 등록하고, 배포·비로그인 차단 검사에 성공하면 앱의 API 주소를 자동 설정합니다. 실제 AI 요청은 보내지 않습니다. 자세한 절차는 [배포 안내](docs/DEPLOYMENT.md)를 참고하세요.

이미지는 npm run assets:optimize로 원본에서 손실 없는 WebP를 재생성합니다. 원래 크기와 투명도를 유지합니다.
