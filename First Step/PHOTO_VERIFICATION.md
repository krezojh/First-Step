# 물 마시기 사진 인증

1. `.env.example`을 `.env.local`로 복사하고 `OPENAI_API_KEY`에 본인의 API 키를 넣습니다. 키를 채팅에 보내거나 `VITE_` 환경변수로 설정하지 마세요.
2. 프로젝트에서 `npm run dev`를 실행합니다. 이미 실행 중이면 재시작해야 키 설정과 서버 변경이 적용됩니다.
3. 물 배지 → 물 마시기 → 촬영 또는 업로드 → AI로 사진 확인하기 → 물 모으기.

모바일의 사진 촬영 버튼은 기기에서 제공하는 카메라 선택기를 사용합니다. 데스크톱에서는 파일 선택기가 열릴 수 있습니다. JPG/PNG/WEBP, 최대 10MB를 지원하며, 사진은 브라우저에서 최대 1280px JPEG로 변환한 뒤 전송합니다.

API 키는 Vite 서버에서만 읽습니다. 개발 서버와 `npm run build` 후 `npm run preview`에서 인증 API가 동작합니다. 정적 호스팅에 dist 폴더만 올리면 API가 동작하지 않습니다. 공개 배포 시 별도 서버에 이 핸들러를 연결하고 사용자 인증·요청 제한을 추가해야 합니다. 현재는 로컬 프로토타입이며 동시에 한 요청만 처리합니다.

사진은 앱 서버에 저장하지 않고 OpenAI로 전달합니다. Responses 요청은 `store: false`로 설정하지만 OpenAI의 별도 데이터 처리 정책까지 보관 없음으로 보장하지 않습니다. 사진 인증은 기존 '사진을 기기에만 보관' 기획에서 바뀐 흐름입니다.

AI는 물을 마셨다는 행동을 증명하지 않고 물이 든 컵의 시각적 단서만 판단합니다. 확인이 애매하거나 API 오류가 발생하면 미션과 물 게이지는 그대로 두고 재시도를 안내합니다. 확인 후 '물 모으기'를 누를 때 기존 미션 보상 로직을 한 번 실행합니다. 새로고침하면 기록이 초기화되는 기존 앱 구조는 그대로입니다.

API 키가 없을 때는 준비 중 메시지를 표시합니다. 실제 AI 판단에는 유효한 키와 API 사용 가능한 계정이 필요합니다.

## OpenRouter 연결

`sk-or-v1-`로 시작하는 OpenRouter 키는 기존 `OPENAI_API_KEY`에 입력되어 있어도 자동으로 OpenRouter에 연결합니다. 키를 다시 입력할 필요가 없습니다. 모델 `gpt-4.1-mini`는 OpenRouter에서 `openai/gpt-4.1-mini`로 변환됩니다.

명시적으로 설정하려면 `AI_PROVIDER=openrouter`, `OPENROUTER_API_KEY=본인의 키`, `AI_VISION_MODEL=openai/gpt-4.1-mini`를 사용합니다. 현재 승인된 경로에 맞춰 OpenRouter 사용 시 GPT-4.1 mini와 OpenAI 제공사로 제한하며, 다른 제공사로의 자동 전환을 비활성화했습니다.

OpenRouter 사용 시 사진은 앱 서버 → OpenRouter → OpenAI 경로로 전송됩니다. 화면에도 이 경로를 안내합니다. 앱 서버에 사진을 저장하지 않지만 외부 서비스의 보관 정책까지 '보관 없음'으로 보장하지는 않습니다. 제공사 선택에 `data_collection: deny`를 요청합니다.

키 인증, 권한, 잔액, 요청 한도, 모델 설정, 시간 초과, 응답 형식 오류를 구분해 안내합니다. 원본 오류 응답과 키는 화면이나 로그에 출력하지 않습니다.

공식 구현 참고: https://developers.openai.com/api/docs/guides/images-vision 및 https://developers.openai.com/api/docs/guides/structured-outputs
