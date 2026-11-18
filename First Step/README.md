# First Step

React + Vite로 만드는 모바일 중심 꽃 돌봄 앱입니다. 계정별 꽃·정원·미션 정보를 Supabase에 저장하고 오프라인 변경은 기기에 먼저 보관합니다. Android 네이티브 프로젝트는 아직 포함하지 않습니다.

## 실행

Node.js 24 이상에서 이 폴더를 열고 npm ci를 실행한 다음 .env.example을 .env.local로 복사해 설정하고 npm run dev로 시작합니다. 사진 인증에는 로그인과 현재 버전의 동의 이력이 필요합니다. AI 키에는 VITE_ 접두사를 붙이지 마세요.

## 검증

- npm run lint
- npm test
- npm run build
- npx playwright install chromium
- npm run test:browser
- npm run test:soundscape

Windows의 설치된 Chrome은 FIRST_STEP_BROWSER_CHANNEL=chrome으로 선택합니다. 테스트는 실제 계정·AI 서비스를 사용하지 않습니다.

추가 SQL까지 검사하려면 FIRST_STEP_SQL_DIR을 별도로 전달받은 SQL 폴더 경로로 지정하고 npm test를 실행합니다. 미지정 시 기존 DB 검사는 유지하고 추가 SQL 검사 3개는 건너뛴 사실을 표시합니다.

## 화면

- 꽃: 모은 자원을 선택해 공급합니다. 물은 꽃을 누르거나 드래그하는 동안 공급됩니다.
- 미션: 요소 뱃지에서 미션을 선택합니다. 일부 사진·캡처는 선택 즉시 AI로 전송하며, 다른 미션은 타이머·메모·시종 버튼 등을 사용합니다.
- 기록: 완료 정보와 기기에 남은 인증 사진을 봅니다. 목록은 40개씩 펼치고 사진은 화면에 필요할 때만 읽습니다.
- 나: 꽃 변경, 큰 글씨·소리·정원 시간 설정, 약관, 기기 내 사진·메모 삭제를 제공합니다.

성장은 씨앗·새싹·줄기·봉오리·반개·만개의 여섯 단계입니다. 시연 단축키 W/L/R/G/1은 프로젝트 요청에 따라 유지하며 키보드 연결 기기에서도 동작합니다.

버튼·물·공기·흙·햇빛·꽃 성장 효과음은 `public/audio/effects/`의 WAV 6종을 재생합니다. 배경음악과 효과음 설정은 기기에 각각 저장하며, 효과음을 끄면 재생 중인 효과음도 멈춥니다. 음원 출처·파일 정보는 [오디오 안내](public/audio/README.md)를 참고하세요.

## 코드 위치

| 경로 | 역할 |
| --- | --- |
| src/main.jsx, src/Onboarding.jsx | 로그인·동의 버전 확인·설문 |
| src/App.jsx, src/TabApp.jsx | 정원 입력과 화면 구성, 탭 연결 |
| src/components/ | 공통 모달, 필요한 사진만 읽는 뷰 |
| src/features/garden/ | 성장 그림 배치와 Canvas 효과 |
| shared/gardenRules.js, shared/missions.js | 단계·공급량·꽃 종류·미션 정의 |
| shared/gardenReducer.js | 미션 보상과 시간 기준 자원 소진 |
| shared/gardenState.js | 계정별 저장 묶음, 재시도·충돌 처리 |
| shared/missionHistory.js | IndexedDB, 사진 Blob·메타데이터 분리 |
| shared/consents.js | 화면의 실제 약관과 버전, 동의 검증 |
| server/ | 사진 인증 API와 자동 테스트 |
| supabase/migrations/ | DB 변경 이력 |
| public/images/ | 앱에서 사용하는 WebP |
| design-assets/originals/ | 원본 PNG·이전 실험 그림. 웹 빌드 제외 |

## 배포

기존 DB 변경에 이어 별도로 전달받은 추가 SQL 3개를 적용한 다음 앱과 API를 배포합니다. 추가 SQL과 파기 예약 SQL은 저장소에 포함하지 않습니다. [배포·운영 안내](docs/DEPLOYMENT.md), [저장 구조](PERSISTENCE.md), [약관 확인사항](docs/POLICIES.md)을 참고하세요. 코드 수정만으로 실제 Supabase 설정은 변경되지 않습니다.

별도 API 서버는 npm run start:api로 실행합니다. 모바일 앱·정적 웹에서는 VITE_API_BASE_URL을 해당 HTTPS 서버 주소로 지정합니다. Vite 개발 서버와 preview에도 같은 API가 연결됩니다.

Supabase Edge Functions를 사용하려면 일회성 `npx supabase@3.0.0 login` 후 `npm run deploy:api`를 실행합니다. 기존 설정에서 필요한 서버 비밀 설정만 등록하고, 배포·비로그인 차단 검사에 성공하면 앱의 API 주소를 자동 설정합니다. 실제 AI 요청은 보내지 않습니다. 자세한 절차는 [배포 안내](docs/DEPLOYMENT.md)를 참고하세요.

이미지는 npm run assets:optimize로 원본에서 손실 없는 WebP를 재생성합니다. 원래 크기와 투명도를 유지합니다.
