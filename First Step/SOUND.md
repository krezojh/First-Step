# First Step 사운드 시스템

## 음원과 라이선스

- BGM: **Forest Whisper Theme** by Cleyton Kauffman (OpenGameArt, **CC0**).
- 출처: https://opengameart.org/content/forest-whisper-theme
- 원본: https://opengameart.org/sites/default/files/forest_whisper_theme.zip
- 앱은 저장소에 포함된 `public/audio/forest-whisper-theme.ogg`를 반복 재생한다. 원본 ZIP의 OGG를 수정 없이 포함하며, 출처와 라이선스는 `public/audio/README.md`에 기록한다.
- 버튼·물·공기·흙·햇빛·성장 효과음은 현재 웹 오디오로 생성하는 **임시 사운드 디자인**이다. 외부 효과음 파일을 가져온 것은 아니다. 별도 저작권 자산 없이 동작한다.

## 설치 및 실행

음원이 Git에 포함되어 있으므로 저장소를 내려받으면 함께 제공된다. 실행·빌드 중 외부 음원 서버에 접속하거나 별도로 다운로드하지 않는다.

```bash
cd "First Step"
npm ci
npm run dev
```

`npm run build` 시 Vite가 음원을 `dist/audio/forest-whisper-theme.ogg`로 복사한다. 오프라인 패키지나 APK에도 이 파일을 함께 포함한다.

## 사용자 경험

- '나 → 소리 설정'에서 배경음악과 효과음을 각각 켜고 끈다.
- 배경음악은 기본 **꺼짐**. 사용자의 조작 없이 처음부터 소리를 내지 않는다.
- 효과음은 기본 켜짐. 버튼에는 부드러운 악기음, 인증 보상과 요소 공급에는 자연 요소별 반응음, 성장 시에는 상승하는 음계를 사용한다.
- 설정은 기기 로컬 저장소에 보관한다. 다른 계정의 정원 성장/미션 데이터에는 영향을 주지 않는다.
- 화면 전환 중에도 BGM은 유지된다. 백그라운드 전환 시 중단하고 복귀 후 브라우저 정책이 허용하면 재개한다.
- 무음/자동재생 제한, 오디오 출력 장치 제한 시에는 앱 동작을 막지 않는다.

## 최종 QA

1. `public/audio/forest-whisper-theme.ogg`와 빌드의 `dist/audio/forest-whisper-theme.ogg`가 같은 파일인지 확인.
2. `npm run build`, `npm test`, `npm run lint` 수행.
3. Android Chrome과 데스크톱에서 설정 on/off, 탭 전환, 화면 잠금, 새로고침 확인.
4. 물·햇빛·공기·흙별 인증 보상과 공급 시 각각의 효과음을 확인.
5. 모바일에서 BGM 크기, 효과음 볼륨, 사용자 볼륨 설정 및 반복 지점 청취.
