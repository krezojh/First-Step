// 사진이 얼마나 흐리고 얼마나 어두운지 코드로 잰다.
//
// 모델에게 "흐린가요?"를 묻지 않는다. 흐림은 모델에게 '모르겠음'이 아니라
// '없음'으로 도착하기 때문이다. 초점은 픽셀에서 직접 재야 한다.
//
//   npm run photo:quality -- "./example-data/검증/양치하기"
//   npm run photo:quality -- "./example-data/검증/양치하기" --join "./example-data/검증/_결과_brush.json"
//
// --join 에 판정 결과를 주면 사진마다 선명도·밝기와 판정을 나란히 찍고,
// 통과한 사진과 반려된 사진의 선명도 분포를 갈라 보여 준다.
// 그 경계가 인앱 카메라에 걸 초점 문턱값이 된다.
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import sharp from 'sharp';

const EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
// 선명도는 해상도에 따라 값이 달라지므로 같은 폭으로 맞춰 놓고 잰다.
// 앱이 보내는 1280보다 크게 두는 이유는, 게이트가 줄이기 '전에' 돌아야 하기 때문이다
const WIDTH = 1024;

const argv = process.argv.slice(2);
const flags = {};
const roots = [];
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i].startsWith('--')) { flags[argv[i].slice(2)] = argv[i + 1]; i += 1; }
  else roots.push(argv[i]);
}
if (!roots.length) {
  console.error('사진 폴더 경로를 주세요.  예:  npm run photo:quality -- "./example-data/검증/양치하기"');
  process.exit(1);
}

// 라플라시안 분산. 초점이 맞은 사진은 가장자리가 뚜렷해 분산이 크고,
// 흔들린 사진은 가장자리가 뭉개져 작아진다
function laplacianVariance(data, width, height) {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const v = data[i - width] + data[i + width] + data[i - 1] + data[i + 1] - 4 * data[i];
      sum += v; sumSq += v * v; n += 1;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

async function measure(path) {
  const grey = sharp(path).rotate().resize({ width: WIDTH, withoutEnlargement: true }).greyscale();
  const { data, info } = await grey.raw().toBuffer({ resolveWithObject: true });
  const sharpness = laplacianVariance(data, info.width, info.height);
  let sum = 0;
  for (const v of data) sum += v;
  const sorted = Uint8Array.from(data).sort();
  return {
    sharpness: Math.round(sharpness * 10) / 10,
    brightness: Math.round(sum / data.length),      // 평균 밝기 0~255
    darkTail: sorted[Math.floor(sorted.length * 0.1)], // 어두운 쪽 10% 지점
    pixels: `${info.width}x${info.height}`,
  };
}

async function collect(dir) {
  const found = [];
  for (const name of (await readdir(dir)).sort()) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) { found.push(...await collect(path)); continue; }
    if (EXT.has(extname(name).toLowerCase())) found.push(path);
  }
  return found;
}

const pct = (values, p) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] * 10) / 10;
};

async function main() {
  const files = [];
  for (const dir of roots) files.push(...await collect(dir));
  if (!files.length) { console.error('사진을 못 찾았어요.'); process.exit(1); }

  // 판정 결과를 붙인다. 통과(accepted/uncertain)인지 반려인지만 쓴다
  const verdictOf = new Map();
  if (flags.join) {
    try {
      const prior = JSON.parse(await readFile(flags.join, 'utf8'));
      for (const row of prior.rows ?? []) {
        const passes = (row.verdicts ?? []).filter((v) => v === 'accepted' || v === 'uncertain').length;
        verdictOf.set(basename(row.path), { passes, of: (row.verdicts ?? []).length, should: row.shouldPass });
      }
      console.log(`판정 ${verdictOf.size}장을 붙입니다: ${flags.join}\n`);
    } catch { console.log(`${flags.join}을 읽지 못했어요. 선명도만 잽니다\n`); }
  }

  const rows = [];
  for (const path of files) {
    const m = await measure(path);
    const v = verdictOf.get(basename(path)) ?? null;
    rows.push({ file: basename(path), ...m, ...(v ? { passes: v.passes, of: v.of, shouldPass: v.should } : {}) });
  }
  rows.sort((a, b) => a.sharpness - b.sharpness);

  const head = `${'선명도'.padEnd(9)}${'밝기'.padEnd(6)}${'어두운쪽'.padEnd(9)}${verdictOf.size ? '판정    ' : ''}파일`;
  console.log(head);
  console.log('-'.repeat(head.length + 10));
  for (const r of rows) {
    const mark = r.passes === undefined ? ''
      : (r.passes === r.of ? '통과' : r.passes === 0 ? '반려' : `${r.passes}/${r.of}`).padEnd(8);
    console.log(`${String(r.sharpness).padEnd(9)}${String(r.brightness).padEnd(6)}${String(r.darkTail).padEnd(9)}${mark}${r.file}`);
  }

  if (verdictOf.size) {
    const judged = rows.filter((r) => r.passes !== undefined && r.shouldPass);
    const ok = judged.filter((r) => r.passes === r.of).map((r) => r.sharpness);
    const no = judged.filter((r) => r.passes === 0).map((r) => r.sharpness);
    console.log(`\n통과한 양성 ${ok.length}장  선명도 최저 ${pct(ok, 0)} / 25% ${pct(ok, 0.25)} / 중앙 ${pct(ok, 0.5)}`);
    console.log(`반려된 양성 ${no.length}장  선명도 최고 ${pct(no, 0.999)} / 중앙 ${pct(no, 0.5)}`);
    if (ok.length && no.length) {
      const floor = pct(ok, 0);
      const ceiling = pct(no, 0.999);
      console.log(floor > ceiling
        ? `\n두 분포가 갈립니다. 선명도 ${floor} 아래를 코드에서 막으면 이 오거부들이 애초에 올라오지 않습니다`
        : `\n두 분포가 겹칩니다(${ceiling} ~ ${floor}). 흐림만으로는 설명되지 않는 오거부가 있다는 뜻입니다`);
    }
  }

  const out = join(roots[0], '_선명도.csv');
  const keys = ['file', 'sharpness', 'brightness', 'darkTail', 'pixels', 'passes', 'of', 'shouldPass'];
  await writeFile(out, `\uFEFF${keys.join(',')}\n${rows.map((r) => keys.map((k) => r[k] ?? '').join(',')).join('\n')}\n`, 'utf8');
  console.log(`\n표: ${out}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
