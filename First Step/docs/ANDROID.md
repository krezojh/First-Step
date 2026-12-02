# Android APK 빌드

웹 소스는 기존 `src/`, `shared/`, `public/`을 사용합니다. Capacitor 8 빌드 환경은 `android-wrapper/`에 분리되어 있어 웹의 `npm ci`, `npm run dev`, 테스트가 그대로 동작합니다. Android 프로젝트는 고정한 Capacitor 직접 의존성으로 처음 동기화할 때 생성합니다. 생성된 Android 프로젝트와 웹 빌드 복사본은 Git에 올리지 않습니다. 네이티브 코드를 직접 수정하는 경우 별도로 관리해야 합니다.

## 준비

- Node.js 24 이상
- Android Studio 2025.2.1 이상, JDK 21, Android SDK 36 및 Build Tools
- 기존 앱에 업데이트 설치하려면 기존 APK와 동일한 applicationId 및 서명 인증서가 필요합니다. 현재 설정의 `io.github.krezojh.firststep`은 기존 ID를 확인하지 못해 정한 개발용 ID입니다. 기존 ID를 확인하면 최초 sync 전에 `android-wrapper/capacitor.config.json`의 appId를 맞추세요. debug 서명은 운영 서명과 별개입니다.

## 실행

```sh
cd "First Step"
npm ci
npm run android:setup
npm run android:apk
```

APK: `android-wrapper/android/app/build/outputs/apk/debug/app-debug.apk`.

Android Studio를 열려면 `npm run android:open`을 실행합니다. 웹 소스를 고친 후에는 `npm run android:apk` 또는 `npm run android:sync`로 다시 동기화합니다. 생성된 프로젝트는 다음 빌드에서도 재사용합니다.

## 계정 및 사진 인증

실제 서비스를 사용할 APK에는 `.env.local`에 VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY(공개 anon 키), VITE_API_BASE_URL(배포된 HTTPS API)을 설정합니다. AI 키 및 서비스 역할 키는 웹 빌드에 넣지 않습니다. API CORS에 `https://localhost`를 허용해야 합니다. 이메일 인증 링크는 VITE_AUTH_REDIRECT_URL로 실제 허용된 웹 주소를 설정하고 인증 후 앱에서 로그인합니다. 네이티브 이메일 딥링크는 아직 지원하지 않습니다.

## 카메라

사진 미션은 앱 안에서 뒷면 카메라를 켜서 비추면 자동으로 찍고 판정합니다(`src/cameraStream.js`). 생성된 Android 프로젝트는 Git에 없으므로 `android:sync`가 매번 `AndroidManifest.xml`에 `CAMERA` 권한과 선택 사항인 카메라 기능을 넣습니다. 처음 카메라를 켤 때 Android가 권한을 묻고, 거부하면 사진 올리기로 진행합니다. 휴대폰 충전 미션은 별도 권한 없이 충전 상태를 확인합니다.

## 알림

LocalNotifications가 네이티브 프로젝트에 등록됐는지 동기화 시 검사합니다. 나 → 환경 설정 → 전체 돌봄 알림에서 Android 권한을 허용하면 14:30, 22:00, 23:30 예약을 요청합니다. 실제 종료 상태의 수신, 로그아웃 취소 및 절전·재부팅 후 동작은 실기기에서 확인해야 합니다.

## 자동 빌드

GitHub Actions의 Build First Step Android는 별도 비밀 값 없이 debug APK를 빌드하고 산출물로 올립니다. 이 APK는 운영 계정·AI 연결을 검증하는 빌드가 아니며 배포 서명도 아닙니다. 웹 테스트 워크플로는 그대로 유지합니다.

공식 문서: https://capacitorjs.com/docs/v8/android
