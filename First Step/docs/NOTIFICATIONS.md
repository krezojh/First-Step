# Android 돌봄 알림 연결

기본값은 꺼짐입니다. 나 → 환경 설정 → 알림에서 전체 돌봄 알림을 켜면 오후 2시 30분, 밤 10시, 밤 11시 30분 알림이 모두 예약되며, 끄면 세 알림이 모두 취소됩니다. 사용자가 활성화할 때만 OS 알림 권한을 요청합니다. 서버 푸시가 아니라 기기 자체에 예약하는 로컬 알림이므로 사용자 행동을 추적하지 않습니다. 일반 웹 브라우저에서는 예약을 지원하지 않으며, 플러그인이 없으면 설정을 비활성화합니다.

현재 저장소에 Android/Capacitor 프로젝트가 없으므로 **기존 APK를 만드는 Capacitor 프로젝트에서** 같은 메이저 버전의 `@capacitor/local-notifications`를 설치하고 동기화해야 합니다. 예를 들어 Capacitor 8을 사용한다면 다음을 실행합니다.

```sh
npm install @capacitor/local-notifications@8
npx cap sync android
```

최신 웹 소스의 빌드 결과를 해당 래퍼의 webDir에 연결하고 APK를 다시 빌드합니다. 앱이 Android의 Capacitor 네이티브 브리지에서 LocalNotifications 플러그인을 확인할 수 있어야 합니다. 브라우저에서 플러그인을 흉내 내지 않습니다. 알림을 초 단위로 정확히 보낼 필요가 없으므로 별도의 정확한 알람 권한은 요청하지 않습니다. Android의 절전 상태 및 알림 설정에 따라 지연되거나 전달되지 않을 수 있습니다.

검증: `npm test`에서 세 시간대 일괄 예약·취소, 허용/거부, 재예약·취소, 무관한 알림 보존, 부분 실패 정리 로직을 mock으로 검사합니다. 실제 Android 종료 상태에서의 예약/수신, 권한 거부, 로그아웃 취소, 재부팅 및 시간대 변경은 실기기에서 별도로 확인해야 합니다.

공식 문서: https://capacitorjs.com/docs/apis/local-notifications
