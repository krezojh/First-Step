# First Step 사운드 시스템

## 음원과 라이선스

- 기본 BGM은 geoffharvey의 **The Tree of Life - Fantasy RPG** (Pixabay Content License)다.
- 출처: https://pixabay.com/music/ambient-the-tree-of-life-fantasy-rpg-392751/
- 기본곡 파일은 `public/audio/geoffharvey-the-tree-of-life-fantasy-rpg-392751.mp3`에 있다.
- 기본곡 파일을 불러오거나 디코딩할 수 없으면 Cleyton Kauffman의 **Forest Whisper Theme** (CC0)를 재생한다.
- 새 음원은 앱의 구성 요소로만 사용하며 독립적인 음원 배포를 하지 않는다. 라이선스: https://pixabay.com/service/license-summary/
- 버튼·물·공기·흙·햇빛·성장 효과음은 `public/audio/effects/`의 WAV 파일을 재생한다.
- 1분 명상이 끝날 때 InspectorJ의 **Bird Whistling, Single, Robin, A.wav** (Freesound.org, CC BY 4.0)를 다듬어 `effects/07-bird.wav`로 재생한다. 출처는 앱의 '나 → 소리 설정'에 표시한다. 자세한 변경 내역은 `public/audio/README.md`.
- 100보 걷기는 걸음마다 짧은 '톡'(효과음 설정을 따름)을, 다 채우면 '띵-동'을 기기에서 합성해 낸다(`src/gentleSound.js`).

## 설치 및 실행

배경음악 두 곡과 효과음은 저장소에 포함되어 있다. 앱은 파일을 빌드에 포함해 로컬 경로에서 불러온다.

```bash
cd "First Step"
npm ci
npm run dev
```

`npm run build` 시 Vite가 음원을 `dist/audio/`에 복사한다.

## 사용자 경험

- '나 → 소리 설정'에서 배경음악과 효과음을 각각 켜고 끈다.
- 배경음악은 기본 **꺼짐**. 사용자의 조작 없이 처음부터 소리를 내지 않는다.
- 효과음은 기본 켜짐. 버튼에는 부드러운 악기음, 인증 보상과 요소 공급에는 자연 요소별 반응음, 성장 시에는 상승하는 음계를 사용한다.
- 설정은 기기 로컬 저장소에 보관한다. 다른 계정의 정원 성장/미션 데이터에는 영향을 주지 않는다.
- 화면 전환 중에도 BGM은 유지된다. 백그라운드 전환 시 중단하고 복귀 후 브라우저 정책이 허용하면 재개한다.
- 무음/자동재생 제한, 오디오 출력 장치 제한 시에는 앱 동작을 막지 않는다.

## 최종 QA

1. `npm run test:soundscape`로 기본 MP3 재생과 파일 로드 실패 시 대체곡 전환을 확인.
2. `npm run build`, `npm test`, `npm run lint` 수행.
3. Android Chrome과 데스크톱에서 설정 on/off, 탭 전환, 화면 잠금, 새로고침 확인.
4. 물·햇빛·공기·흙별 인증 보상과 공급 시 각각의 효과음을 확인.
5. 모바일에서 BGM 크기, 효과음 볼륨, 사용자 볼륨 설정 및 반복 지점 청취.
