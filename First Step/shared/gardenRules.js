export const RESOURCE_KINDS = ['water', 'sun', 'air', 'soil'];
export const EMPTY_COUNTS = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, 0]));
// ── 공급·그릇 표 ──────────────────────────────
// 상태는 6개(씨앗~만개), 요구는 5개다. 마지막 상태인 만개에는 요구가 없다
// 단계별 공급 합계: 2 · 5 · 5 · 8 · 8 = 28회
// 단계별 그릇 칸수: 1 · 2 · 2 · 2 · 3
// 단계별 미션 수  = 공급 × 그릇 = 2 + 10 + 10 + 16 + 24 = 62개
// 하루에 요소당 한 번만 공급하므로 주 요소의 11회가 만개까지의 최소 일수가 된다
export const VESSEL = [1, 2, 2, 2, 3];
// 요소를 역할(주/보조/흙)로 두고, 꽃마다 어떤 요소가 그 역할을 맡는지만 바꾼다.
// 보조 둘은 요구량이 같고, 구분은 뱃지 배치 순서에만 쓴다.
// 흙은 역할 회전에 넣지 않는다. 어느 꽃에게나 같은 땅이다.
// 열 = 요구 번호(씨앗→새싹 … 반개→만개). 모든 열은 단조 비감소다.
export const SUPPLY_SHAPE = {
  main: [1, 2, 2, 3, 3],   // 11회 · 24미션
  second: [0, 1, 1, 2, 2], //  6회 · 14미션
  third: [0, 1, 1, 2, 2],  //  6회 · 14미션
  soil: [1, 1, 1, 1, 1],   //  5회 · 10미션
};
export const FLOWERS = {
  crocus: { name: '크로커스', art: 'crocus', main: 'water', second: 'air', third: 'sun' },
  daisy: { name: '데이지', art: 'bellis', main: 'sun', second: 'water', third: 'air' },
  anemone: { name: '아네모네', art: 'anemone', main: 'air', second: 'water', third: 'sun' },
};
export const ROLES = ['main', 'second', 'third'];

// 단계가 오를수록 높은 tier가 섞여 나온다. 점수가 아니라 등장 확률이다
// 행 = 단계(씨앗~만개), 열 = tier 1·2·3. 0이면 그 단계에서는 아예 나오지 않는다
// 1단계만 → 2단계가 섞이고 → 봉오리에서 3단계가 처음 보인다
export const TIER_WEIGHT = [
  [8, 0, 0], // 씨앗
  [6, 1, 0], // 새싹
  [3, 3, 0], // 줄기
  [2, 4, 1], // 봉오리
  [1, 3, 3], // 반개
  [1, 3, 3], // 만개
];

export const STAGES = ['씨앗', '새싹', '줄기', '봉오리', '반개', '만개'];
export const STAGE_NAMES = ['🫘 씨앗 단계', '🌱 새싹 단계', '🌿 줄기 단계', '🌷 봉오리 단계', '🌸 반개 단계', '🌺 만개'];
export const STAGE_FRAME = [0, 2, 5, 8, 11, 13];
// 첫 싹만 즉시 튼다. 처음 공급한 사람에게는 작동한다는 증거가 바로 필요하다.
// 그 뒤로는 새싹→줄기가 장당 한 시간, 나머지는 장당 두 시간. 다 합쳐 19시간이라
// 성장은 지켜보는 것이 아니라 들를 때마다 달라져 있는 것이 된다
export const GROWTH_HOURS = [0, 3, 6, 6, 4];
export const LAST_STAGE = STAGE_NAMES.length - 1;


const getHourDistance = (h1, h2) => {
  const diff = Math.abs(h1 - h2);
  return Math.min(diff, 24 - diff);
};

// 정원의 하루는 창밖의 하루와 같은 시각에 저물어야 한다. 해질녘을 18시 30분에
// 고정해 두면 일몰이 17시 33분인 11월 저녁 8시가 아직 노을로 보인다.
// 서울의 실제 일몰은 12월 17시 17분부터 6월 19시 56분까지 2시간 40분을 움직인다.
// NOAA 약식 태양 위치 계산. 위치 권한을 묻지 않도록 한국 좌표를 고정으로 둔다
const GARDEN_LAT = 37.5665;
const GARDEN_LON = 126.978;
const GARDEN_TZ = 9;
export const sunTimes = (date) => {
  const yearStart = Date.UTC(date.getFullYear(), 0, 0);
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOfYear = Math.round((today - yearStart) / 86400000);
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 0.5);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const lat = (GARDEN_LAT * Math.PI) / 180;
  const cosHour = Math.cos((90.833 * Math.PI) / 180) / (Math.cos(lat) * Math.cos(decl))
    - Math.tan(lat) * Math.tan(decl);
  // 백야·극야에서만 범위를 벗어난다. 그때는 6시·18시로 돌아간다
  const hourAngle = Math.abs(cosHour) > 1 ? 90 : (Math.acos(cosHour) * 180) / Math.PI;
  return {
    sunrise: (720 - 4 * (GARDEN_LON + hourAngle) - eqTime) / 60 + GARDEN_TZ,
    sunset: (720 - 4 * (GARDEN_LON - hourAngle) - eqTime) / 60 + GARDEN_TZ,
  };
};

export const calculateWeight = (currentHour, centerHour, range) => {
  const dist = getHourDistance(currentHour, centerHour);
  if (dist >= range) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / range));
};
