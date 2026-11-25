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
// 요소 → 그 꽃에서 맡은 역할(main/second/third, 흙은 soil)
export const roleOfKind = (flowerKey, kind) => {
  if (kind === 'soil') return 'soil';
  const flower = FLOWERS[flowerKey] ?? FLOWERS.crocus;
  return ROLES.find((role) => flower[role] === kind) ?? 'third';
};
// 이번 단계에 줄 몫 중 얼마나 줬나(0~1). 넘치게 준 요소가 모자란 요소를 대신 채우지는 않는다
export const supplyProgress = (stage, given, flowerKey) => {
  let need = 0;
  let done = 0;
  RESOURCE_KINDS.forEach((kind) => {
    const n = SUPPLY_SHAPE[roleOfKind(flowerKey, kind)][stage] ?? 0;
    need += n;
    done += Math.min(n, given?.[kind] ?? 0);
  });
  return need ? done / need : 0;
};

// ── 조약돌 ──────────────────────────────
// 공급했는데 꽃이 당장 아무 반응이 없을 때만, 그 요소의 조약돌을 화단에 하나 놓는다.
//  - 꽃 그림이 한 장 넘어가는 공급, 단계 몫을 다 채워 기다림·맞이가 시작되는 공급은
//    그 자체로 반응이 보이니 돌을 주지 않는다. 씨앗 단계의 두 번은 둘 다 반응이 보인다.
//  - 바로 앞 공급이 돌을 받았다면 이번에는 주지 않는다. 방금 반응을 봤기 때문이다.
// 그래서 돌은 단계별로 0·2·2·3·4개, 만개까지 11개다.
// 어느 공급이 돌을 받는지는 이번 단계에 몇 번째 공급인지로만 정해진다(무엇을 줬는지와 무관)
const stageNeeds = (stage, flowerKey) => Object.fromEntries(RESOURCE_KINDS.map(
  (kind) => [kind, SUPPLY_SHAPE[roleOfKind(flowerKey, kind)][stage] ?? 0]));
// 이번 단계 몫 중 done번까지 줬을 때 대표 그림에서 몇 장 나아갔나 (gardenState의 frameAt과 같은 계산)
const frameStep = (stage, done, total) => {
  const gap = (STAGE_FRAME[stage + 1] ?? STAGE_FRAME[stage]) - STAGE_FRAME[stage];
  return gap > 0 ? Math.min(gap - 1, Math.floor((done / total) * gap)) : 0;
};
// 이번 단계의 k번째 공급(1부터)이 돌을 받는가
const pebbleOnStep = (stage, k, total) => {
  if (k <= 0 || k >= total) return false;
  const quiet = frameStep(stage, k, total) === frameStep(stage, k - 1, total);
  return quiet && !pebbleOnStep(stage, k - 1, total);
};
// given(이번 단계에 이미 준 횟수)에서 kind를 한 번 더 줄 때 돌이 놓이는가
export const earnsPebble = (stage, given, kind, flowerKey) => {
  const needs = stageNeeds(stage, flowerKey);
  const total = RESOURCE_KINDS.reduce((sum, k) => sum + needs[k], 0);
  if (!total) return false;
  // 몫을 넘겨 준 것(개발자 키)은 꽃을 바꾸지 않으니 늘 돌을 받는다
  if ((given?.[kind] ?? 0) >= needs[kind]) return true;
  const done = RESOURCE_KINDS.reduce((sum, k) => sum + Math.min(needs[k], given?.[k] ?? 0), 0);
  return pebbleOnStep(stage, done + 1, total);
};
// 주 요소 → 보조 → 흙을 번갈아 줬을 때 지금 정원(stage·given)까지 놓이는 돌의 요소 목록.
// 단계별 돌 개수를 확인하는 데 쓴다. 화면의 돌은 이것이 아니라 실제로 준 공급의 기록으로 놓인다
export const pebbleKindsFor = (stage, given, flowerKey) => {
  const flower = FLOWERS[flowerKey] ?? FLOWERS.crocus;
  const order = [...ROLES.map((role) => flower[role]), 'soil'];
  const kinds = [];
  const play = (s, counts) => {
    const running = { ...EMPTY_COUNTS };
    const left = { ...EMPTY_COUNTS, ...counts };
    while (order.some((kind) => left[kind] > 0)) {
      order.forEach((kind) => {
        if (left[kind] <= 0) return;
        if (earnsPebble(s, running, kind, flowerKey)) kinds.push(kind);
        running[kind] += 1;
        left[kind] -= 1;
      });
    }
  };
  const last = SUPPLY_SHAPE.main.length;
  for (let s = 0; s < Math.min(stage, last); s += 1) play(s, stageNeeds(s, flowerKey));
  if (stage < last) play(stage, given);
  return kinds;
};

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
// 단계마다의 대표 그림. 그 사이 그림들은 단계 안에서 공급한 만큼 한 장씩 넘어간다
export const STAGE_FRAME = [0, 2, 5, 8, 11, 13];
// 단계를 넘은 뒤 대표 그림이 나타나기까지 기다리는 시간. 첫 싹만 즉시 튼다.
// 처음 공급한 사람에게는 작동한다는 증거가 바로 필요하다.
// 그 뒤의 기다림은 들를 때마다 달라져 있는 것, 오고 있는 것을 만든다
export const GROWTH_HOURS = [0, 3, 6, 6, 4];
export const LAST_STAGE = STAGE_NAMES.length - 1;
// 물·햇빛·공기·흙, 네 공급 연출의 길이를 맞춘다(초). 어느 요소를 주든 꽃과 머무는 시간이 같다.
// 물은 누르고 있는 시간, 햇빛·흙은 저절로 줄어드는 시간, 공기는 숨 두 번이 이 길이다
export const SUPPLY_SECONDS = 9;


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
