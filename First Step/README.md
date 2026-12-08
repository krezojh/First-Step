# First Step — 개발자 가이드

프로젝트 소개와 사용자 경험은 [루트 README](../README.md), 변경 이력은 [CHANGELOG](../CHANGELOG.md)를 참고하세요. 이 문서는 설치, 실행, 검증, 배포를 위한 개발자 문서입니다.

## 1. 개발 환경 및 실행

- Node.js 24 이상
- npm
- 계정 및 사진 인증 기능을 위한 Supabase와 서버 환경 설정

저장소 루트에서 다음 명령을 실행합니다.

```sh
cd "First Step"
npm ci
```

`.env.example`을 `.env.local`로 복사하고 필요한 환경변수를 설정한 후 실행합니다.

```sh
npm run dev
```

실행과 빌드에 필요한 WebP 이미지는 `public/images/`에 포함되어 있습니다. 저장소를 받은 뒤 원본 PNG를 별도로 내려받을 필요는 없습니다.

사진 인증에는 로그인과 현재 버전의 동의 이력이 필요합니다. AI 키에는 `VITE_` 접두사를 붙이지 마세요.

## 2. Android APK

웹 소스를 원본으로 유지하며 별도 Capacitor Android 래퍼를 사용합니다. 생성된 Android 프로젝트는 로컬/CI에서 관리합니다.

```sh
npm run android:setup
npm run android:apk
```

환경 설정, 앱 ID, 알림 권한 및 배포 조건은 [Android 빌드 안내](docs/ANDROID.md)와 [알림 연결 안내](docs/NOTIFICATIONS.md)를 참고하세요.

## 3. 테스트 및 검증

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run test:soundscape
npm run test:stickers
```

Windows에 설치된 Chrome을 사용하려면 `FIRST_STEP_BROWSER_CHANNEL=chrome`을 설정합니다. 테스트는 실제 계정이나 AI 서비스를 사용하지 않습니다.

추가 SQL까지 검사하려면 `FIRST_STEP_SQL_DIR`을 별도로 전달받은 SQL 폴더 경로로 지정하고 `npm test`를 실행합니다. 미지정 시 기존 DB 검사는 유지되고 추가 SQL 검사 3개는 건너뜁니다.

### 응원 스티커 로컬 검증

```sh
npm run dev:stickers
```

[로컬 스티커 화면](http://127.0.0.1:5178)을 엽니다. 운영 Supabase 및 `.env` 파일을 사용하지 않으며, 실제 꽃 화면과 스티커 SQL 함수를 메모리 내 PGlite DB에 연결합니다. 로그인은 테스트 계정으로 대체하고 정원 조회·저장은 mock을 사용합니다. 미션 완료·사진 인증은 검증 범위에 포함되지 않습니다.

1. 꽃 화면 우측 상단 선물 아이콘에서 닉네임을 등록합니다.
2. `새로운 정원 만나기`에서 친구를 등록하거나 `햇살친구`, `나비정원`을 검색합니다.
3. `랜덤 선물`로 친구를 고르고 스티커를 보냅니다. 하루 전송 한도는 5개입니다.
4. 등록 직후 `받은 마음`에서 테스트 친구에게 받은 스티커 2개를 확인합니다.
5. `붙이기`로 배경 위치를 선택하여 저장하고, `위치 수정`과 `떼기`를 검증합니다.

새로고침해도 위치는 유지되지만 서버 재시작 시 DB와 하루 한도가 초기화됩니다. 정원 캐시와 충돌하면 로컬 주소의 사이트 데이터를 지웁니다. DB는 운영 계정이나 다른 기기와 동기화되지 않습니다.

`npm run test:stickers`는 설치된 Chrome을 기본 사용하며, `FIRST_STEP_BROWSER_CHANNEL=msedge` 등으로 변경할 수 있습니다. 테스트 전용 5180 포트를 사용하고 결과와 화면 캡처를 `test-results/stickers/`에 저장합니다. 외부 요청은 차단합니다.

`npm test`에는 실제 마이그레이션을 이용한 닉네임·친구·전송 한도·재시도·수신자 권한·최대 30개 배치 검사가 포함됩니다. 운영 Supabase 인증, PostgREST, 다중 연결 동시성은 별도 테스트 프로젝트에서 확인해야 합니다. 이 명령들은 운영 DB를 변경하거나 배포하지 않습니다.

## 4. 코드 구조

| 경로 | 역할 |
| --- | --- |
| `src/main.jsx`, `src/Onboarding.jsx`, `src/LoadingScreen.jsx` | 자동 진입, 로그인, 동의 버전 확인, 설문, 공통 로딩 |
| `src/App.jsx`, `src/TabApp.jsx` | 정원 입력과 화면 구성, 탭 연결 |
| `src/components/` | 공통 UI와 지연 사진 로딩 |
| `src/features/garden/` | 성장 이미지, 조약돌, Canvas 효과 |
| `src/EncouragementStickers.jsx`, `src/stickers.css` | 친구, 스티커 선물 및 배치 UI |
| `shared/gardenRules.js`, `shared/missions.js` | 꽃 종류, 성장 단계, 공급량, 미션 정의 |
| `shared/gardenReducer.js` | 미션 보상 및 자원 소진 |
| `shared/gardenState.js` | 계정별 저장, 재시도 및 충돌 처리 |
| `shared/missionHistory.js` | IndexedDB 사진 Blob 및 메타데이터 관리 |
| `shared/consents.js` | 약관 버전 및 동의 검증 |
| `server/` | 사진 인증 API 및 자동 테스트 |
| `supabase/migrations/` | DB 변경 이력 |
| `public/images/` | 앱용 WebP 이미지 |
| `public/audio/` | 앱용 음원 |
| `design-assets/originals/` | WebP 재생성을 위해 원본 PNG를 복원하는 로컬 폴더 |
| `android-wrapper/` | Capacitor Android 빌드 환경 |

### 구현 참고사항

- 앱 진입 로딩은 실제 준비 중에만 표시되며 150ms 이내 완료 시 생략합니다.
- 미션 기록 목록은 40개씩 펼치고 사진은 화면에 필요할 때 읽습니다. 첫 꽃 사진은 저장·전송하지 않습니다.
- 조약돌 종류 기록은 계정별 기기 저장소에 보관합니다. 시연 단축키 W/L/R/G/1은 키보드 연결 기기에서도 동작합니다.
- 정원 시간 수동 조절은 개발 빌드에만 표시합니다. 돌봄 알림은 오후 2시 30분, 밤 10시, 밤 11시 30분에 예약되며 기본값은 꺼짐입니다.
- 배경음악과 효과음 설정은 기기에 각각 저장합니다. 버튼·물·공기·흙·햇빛·꽃 성장 효과음은 `public/audio/effects/`의 WAV 6종을 사용하며 효과음을 끄면 재생 중인 효과음도 멈춥니다. [음원 출처 및 파일 정보](public/audio/README.md)를 참고하세요.

원본 PNG는 프로젝트 관리자의 Google Drive `First Step_Images` 폴더에 `First-Step-original-design-png-56cf005.zip`으로 보관합니다. 디자인을 수정하거나 WebP를 다시 만들 때는 관리자에게 ZIP을 받아 저장소 루트에 압축을 풉니다. `First Step/design-assets/originals/`에 PNG가 들어 있는지 확인하고 `First Step/`에서 `npm run assets:optimize`를 실행하면 원래 크기와 투명도를 유지한 WebP를 생성합니다.

## 5. API 및 배포

별도 API 서버 실행:

```sh
npm run start:api
```

모바일 앱과 정적 웹에서는 `VITE_API_BASE_URL`에 HTTPS API 서버 주소를 지정합니다. Vite 개발 서버와 preview에도 같은 API가 연결됩니다.

Supabase Edge Functions를 사용하는 경우:

```sh
npx supabase@3.0.0 login
npm run deploy:api
```

필요한 서버 비밀 설정을 등록하고 배포·비로그인 차단 검사에 성공하면 앱의 API 주소가 자동 설정됩니다. 이 과정에서 실제 AI 요청은 보내지 않습니다.

운영 환경에서는 기존 DB 변경과 별도로 전달받은 추가 SQL 3개, 그리고 `supabase/migrations/20261130193000_encouragement_stickers.sql` 등 미적용 마이그레이션을 확인하고 적용한 후 앱과 API를 배포합니다. 추가 SQL 및 파기 예약 SQL은 저장소에 포함되지 않습니다. 사진 인증 변경은 실제 API 배포 후 검증해야 하며 코드 변경만으로 운영 Supabase가 갱신되지는 않습니다.

- [배포·운영 안내](docs/DEPLOYMENT.md)
- [데이터 저장 구조](PERSISTENCE.md)
- [약관 확인사항](docs/POLICIES.md)
