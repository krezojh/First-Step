import { RESOURCE_THEMES } from './resourceThemes.js';

// stream: 카메라 인증 방식. 없으면 자동 셔터(비추면 찍힘). 'off'는 카메라 없이 사진을 올린다. 'charge'는 충전 상태를 본다
// prep: 시작이 어려운 큰 미션만 쓴다. 하는 법이 아니라 하러 가기까지를 나눈 준비 단계다.
//       { label: 화면에 보일 한 단계, done: 눌렀을 때의 버튼 말 }. 한 번에 하나씩 보이고 언제든 건너뛸 수 있다.
//       버튼은 손이 마른 순간에만 누르게 나눈다. 물을 틀거나 옷을 벗는 것처럼 휴대폰을 내려놓은 뒤의 일은
//       단계로 두지 않는다(누를 수 없고, 앱이 말할 일도 아니다). 시종 미션은 마지막 단계를 누르면 바로 시작된다.
//       verify가 'manual'이면 단계를 끝까지 누르는 것이 곧 완료다(사진을 받지 않는다)
// during: 시종 미션이 진행 중일 때 보일 말
// guide: 처음 안내는 할 일 한 문장에 짧은 덧말 하나까지만. 자세한 조건(이중창, 3분의 1 등)은
//        다시 찍어야 할 때 판정 쪽 안내(photoMissions의 retry)가 보여 준다
export const RESOURCE_MISSIONS = {
  water: {
    name: '물', column: 0, ...RESOURCE_THEMES.water,
    items: [
      { id: 'brush', label: '양치하기', tier: 1, strand: '씻기', verify: 'photo',
        guide: '칫솔에 치약을 짜고 찍어 주세요. 치실이나 가글, 워터픽도 괜찮아요.' },
      { id: 'drink', label: '물 마시기', tier: 1, strand: '마시기', verify: 'photo',
        guide: '물이나 차가 담긴 컵 또는 페트병, 텀블러를 찍어 주세요. 위에서 살짝 내려다보면 수면이 잘 보여요.' },
      { id: 'handwash', label: '손 씻기', tier: 1, strand: '씻기', verify: 'photo',
        guide: '손을 씻은 수도꼭지를 한 장 찍어 주세요. 세면대든 부엌이든 다용도실이든, 물이 나오고 있지 않아도 괜찮아요.' },
      { id: 'rain', label: '비·눈 오는 날', tier: 1, strand: '관찰', verify: 'capture',
        guide: '날씨 앱이나 위젯에서 오늘 비나 눈 소식이 보이는 화면을 캡처해 올려 주세요. 여기가 맑다면 지금 비나 눈이 내리는 다른 도시를 찾아봐도 좋아요.' },
      { id: 'face', label: '세수하기', tier: 2, strand: '씻기', verify: 'bracket',
        during: '세수하는 중',
        guide: '시작을 누르고 세수한 뒤 돌아와 주세요. 찬물이든 따뜻한 물이든 좋아요.' },
      { id: 'laundry', label: '빨래하기', tier: 2, strand: '생활', verify: 'photo',
        prep: [
          { label: '빨랫감을 한곳에 모아 주세요.', done: '모았어요' },
          { label: '세탁기나 대야에 넣어 주세요.', done: '넣었어요' },
          { label: '세제를 넣고 시작해 주세요.', done: '시작했어요' },
        ],
        guide: '돌아가는 세탁기나 널어 둔 빨래를 찍어 주세요. 손빨래도 괜찮아요.' },
      { id: 'wipe', label: '물티슈로 방 닦기', tier: 2, strand: '생활', verify: 'photo',
        guide: '물티슈 한 장을 꺼내 찍어 주세요. 마른 휴지 말고 물티슈로, 방 한 군데만 닦아도 괜찮아요.' },
      { id: 'dishes', label: '설거지하기', tier: 2, strand: '생활', verify: 'photo',
        prep: [
          { label: '그릇을 싱크대로 옮겨 주세요.', done: '옮겼어요' },
          { label: '물을 받아 잠깐 담가 두세요.', done: '담갔어요' },
        ],
        guide: '그릇 하나만 씻어도 괜찮아요. 다 씻으면 엎어 둔 그릇을 찍어 주세요.' },
      { id: 'shower', label: '샤워하기', tier: 3, strand: '씻기', verify: 'bracket',
        prep: [
          { label: '갈아입을 옷과 수건을 꺼내 두세요.', done: '꺼냈어요' },
          { label: '욕실 불을 켜 주세요.', done: '켰어요' },
        ],
        during: '씻는 중',
        guide: '씻고 돌아와 주세요.' },
      { id: 'hair', label: '머리 감기', tier: 3, strand: '씻기', verify: 'bracket',
        prep: [
          { label: '수건을 꺼내 두세요.', done: '꺼냈어요' },
          { label: '욕실 불을 켜 주세요.', done: '켰어요' },
        ],
        during: '감는 중',
        guide: '머리를 감고 돌아와 주세요.' },
    ],
  },
  sun: {
    name: '햇빛', column: 1, ...RESOURCE_THEMES.sun,
    items: [
      { id: 'curtain', label: '커튼 열기', tier: 1, strand: '아침', verify: 'photo', needs: 'window',
        guide: '커튼을 열고 창문을 찍어 주세요. 조금만 열어도, 밤이어도 괜찮아요.' },
      { id: 'temperature', label: '기온 확인', tier: 1, strand: '아침', verify: 'capture',
        guide: '오늘 기온이 보이는 화면을 캡처해 올려 주세요. 날씨 앱이어도, 위젯이나 잠금화면이어도 괜찮아요.' },
      { id: 'lamp', label: '조명 켜기', tier: 1, strand: '조명', verify: 'photo',
        guide: '불을 켠 전등이나 스탠드를 찍어 주세요. 무드등이나 라이트바도 괜찮아요.' },
      { id: 'favorite', label: '마음에 드는 것', tier: 1, strand: '찾기', verify: 'photo', stream: 'off',
        guide: '지금 눈에 들어오는 것 중 마음에 드는 걸 한 장 찍어 주세요. 무엇이든 좋아요.' },
      { id: 'windowview', label: '창밖 보기', tier: 2, strand: '창밖', verify: 'photo', needs: 'window',
        guide: '창에 가까이 서서 바깥 풍경만 담기게 찍어 주세요. 건물이든 하늘이든 좋아요.' },
      { id: 'game', label: '게임하기', tier: 2, strand: '즐기기', verify: 'photoOrCapture',
        guide: '하고 있는 게임 화면을 찍거나 캡처해 주세요. 보드게임이라면 펼쳐 놓은 걸 찍어도 돼요.' },
      { id: 'video', label: '영화·드라마·영상 보기', tier: 2, strand: '즐기기', verify: 'photoOrCapture',
        guide: '보고 있는 영화나 드라마, 긴 영상의 화면을 찍거나 캡처해 주세요. 끝까지 보지 않아도 돼요.' },
      { id: 'clothes', label: '내일 입을 옷 개기', tier: 2, strand: '준비', verify: 'photo',
        guide: '내일 입을 옷 한 벌을 개어 두고 찍어 주세요. 반듯하지 않아도 괜찮아요.' },
      { id: 'diary', label: '오늘 기록', tier: 2, strand: '기록', verify: 'note',
        guide: '오늘 있었던 일이나 떠오르는 걸 한 줄만 적어도 돼요.' },
      { id: 'walk', label: '산책하기', tier: 3, strand: '외출', verify: 'photo',
        prep: [
          { label: '밖에 입을 옷을 입어 주세요.', done: '입었어요' },
          { label: '신발을 신어 주세요.', done: '신었어요' },
          { label: '현관문을 열고 나가 주세요.', done: '나왔어요' },
        ],
        guide: '걷는 동안 눈에 들어온 걸 한 장 남겨 주세요. 멀리 가지 않아도 돼요.' },
    ],
  },
  air: {
    name: '공기', column: 2, ...RESOURCE_THEMES.air,
    items: [
      { id: 'openwindow', label: '창문 열기', tier: 1, strand: '환기', verify: 'photo', needs: 'window',
        guide: '창문을 열고 열린 틈이 보이게 찍어 주세요. 베란다 문이어도 괜찮아요.' },
      { id: 'breathe', label: '심호흡 3번', tier: 1, strand: '숨', verify: 'guided', repeat: 3,
        phases: [
          { label: '들이쉬기', seconds: 3, scale: 'in' },
          { label: '내쉬기', seconds: 4, scale: 'out' },
        ],
        guide: '화면의 동그라미를 따라 천천히 세 번 쉬어 보세요.' },
      { id: 'song', label: '노래 듣기', tier: 1, strand: '소리', verify: 'capture',
        guide: '듣고 있는 음악 앱이나 재생 표시가 보이는 화면을 캡처해 주세요. 유튜브여도 괜찮아요.' },
      { id: 'ceiling', label: '천장 보기', tier: 1, strand: '쉼', verify: 'photo',
        guide: '누운 자리에서 보이는 천장이나 벽을 그대로 찍어 주세요.' },
      { id: 'meditate', label: '1분 명상', tier: 2, strand: '숨', verify: 'timer', seconds: 60,
        guide: '1분 동안 눈을 감고 가만히 있어 볼까요? 1분이 지나면 새소리가 들려요.' },
      { id: 'reading', label: '웹툰·만화·책 보기', tier: 2, strand: '즐기기', verify: 'photoOrCapture',
        guide: '책 사진이나 웹툰 화면을 한 장 담아 주세요. 내용이 보이지 않아도 돼요.' },
      { id: 'sound', label: '소리 기록', tier: 2, strand: '소리', verify: 'record',
        guide: '지금 들리는 소리를 담아 보세요. 빗소리든 바깥 소리든 조용함이든 괜찮아요.' },
      { id: 'sing', label: '노래 부르기', tier: 3, strand: '소리', verify: 'record', replay: false,
        guide: '아는 노래를 소리 내어 불러 보세요. 한 소절만 해도 돼요. 담긴 소리는 다시 들려주지 않고 기기 밖으로도 나가지 않아요.' },
      { id: 'stretch', label: '스트레칭', tier: 2, strand: '움직임', verify: 'guided',
        phases: [
          { label: '목', seconds: 15, pose: 'neck', hint: '고개를 한쪽 어깨로 천천히 기울이고 머물러 주세요. 반대쪽도요.' },
          { label: '기지개', seconds: 15, pose: 'reach', hint: '깍지 낀 손을 머리 위로 쭉 올려 주세요.' },
          { label: '옆구리', seconds: 15, pose: 'side', hint: '한 손을 위로 올리고 반대쪽으로 천천히 기울여 주세요. 좌우 번갈아 가며.' },
          { label: '다리', seconds: 15, pose: 'leg', hint: '앉은 채로 한 다리를 앞으로 뻗고 발끝을 몸쪽으로 당겨 주세요. 좌우 번갈아 가며.' },
        ],
        guide: '앉아서 하는 동작 네 가지를 15초씩 해요. 그림을 따라 자세에서 머물러 주세요.' },
      { id: 'steps', label: '100보 걷기', tier: 2, strand: '움직임', verify: 'steps', steps: 100,
        guide: '핸드폰을 주머니에 넣고 걸으면 인식이 쉬워요. 집 안을 돌아도 돼요.' },
    ],
  },
  soil: {
    name: '흙', column: 3, ...RESOURCE_THEMES.soil,
    items: [
      { id: 'bed', label: '이불 정리', tier: 1, strand: '정리', verify: 'photo',
        guide: '정리한 이부자리를 한 장 찍어 주세요. 반듯하지 않아도 괜찮아요.' },
      { id: 'snack', label: '간식 먹기', tier: 1, strand: '먹기', verify: 'photo',
        guide: '뜯은 과자든 과일이든 컵라면이든, 먹을 것을 한 장 담아 주세요. 음료만 마셨다면 물 마시기로 해 주세요.' },
      { id: 'charge', label: '휴대폰 충전', tier: 1, strand: '생활', verify: 'capture', stream: 'charge',
        guide: '충전기를 꽂아 주세요. 충전이 시작되면 저절로 끝나요. 안 되면 충전 중인 화면을 캡처해 올려 주세요.' },
      { id: 'trash', label: '쓰레기 모으기', tier: 2, strand: '치우기', verify: 'manual',
        prep: [
          { label: '쓰레기통이나 봉투를 가까이 가져와 주세요.', done: '가져왔어요' },
          { label: '눈에 보이는 쓰레기 하나만 먼저 버려 볼까요?', done: '버렸어요' },
          { label: '하나만 버려도 괜찮아요. 더 보이면 몇 개 더 버려도 돼요.', done: '끝났어요' },
        ],
        guide: '배달 용기나 페트병도 좋아요. 내다 버리지 않아도 괜찮아요.' },
      // 모으기의 다음 계단. 집을 나서는 순간이 문턱이라 사진은 받지 않고, 봉투를 든 순간부터 '다녀오는 중'이 된다
      { id: 'takeout', label: '쓰레기 내놓기', tier: 3, strand: '치우기', verify: 'bracket',
        prep: [
          { label: '봉투 하나만 묶어 주세요. 하나만 내놓아도 괜찮아요.', done: '묶었어요' },
          { label: '신발을 신고 봉투를 들어 주세요.', done: '들었어요' },
        ],
        during: '다녀오는 중',
        guide: '봉투 하나만 정해진 곳에 두고 오면 돼요. 사람이 적은 늦은 시간에 다녀와도 괜찮아요.' },
      { id: 'shoes', label: '신발 정리', tier: 2, strand: '정리', verify: 'photo',
        guide: '신발 두 짝 이상이 모두 같은 방향을 보도록 나란히 놓고 찍어 주세요. 한 켤레면 충분하고, 딱 맞출 필요는 없어요.' },
      { id: 'meal', label: '밥 먹기', tier: 2, strand: '먹기', verify: 'photo',
        guide: '그릇이나 접시에 차려 놓은 끼니를 한 장 찍어 주세요. 배달 음식도, 냄비째 먹는 것도, 다 먹고 난 자리도 괜찮아요.' },
    ],
  },
};
