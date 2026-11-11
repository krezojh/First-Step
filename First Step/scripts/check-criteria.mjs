// 사진 인증 기준을 실제 사진으로 재는 도구.
//
// 재는 것은 모델의 시력이 아니라 photoMissions.js에 쓴 criteria 문장이다.
// 앱과 같은 judgePhoto를 그대로 부르고, 사진도 앱과 같이 1280px JPEG으로 줄여 보낸다.
//
//   npm run check:criteria -- "C:\Users\LSM\Desktop\개화\검증"
//   npm run check:criteria -- "...\검증" --repeat 3
//   npm run check:criteria -- "...\검증\창밖보기" --as openwindow   (교차 검사)
//
// 사진은 미션 이름의 폴더에 넣으면 된다. 폴더 이름은 미션 이름(양치하기)이나 id(brush) 둘 다 된다.
// 폴더나 파일 이름에 '아님'이나 'no'가 들어가면 통과하면 안 되는 사진으로 센다.
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import sharp from 'sharp';
import { getAISettings, judgePhoto } from '../server/verify-water.js';
import { PHOTO_MISSIONS } from '../shared/photoMissions.js';
import { RESOURCE_MISSIONS } from '../shared/missions.js';

const EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const CONCURRENCY = 3;
const tight = (value) => value.replace(/[\s_·-]/g, '').toLowerCase();

// 폴더 이름 → 미션 id. '양치하기'도 'brush'도 받고,
// 미션 이름과 조금 달라도('빨래하기' ↔ '빨래 돌리기') 앞글자로 찾아 준다
const BY_NAME = new Map();
const ALL = [];
for (const resource of Object.values(RESOURCE_MISSIONS)) {
  for (const mission of resource.items) {
    BY_NAME.set(tight(mission.id), mission.id);
    BY_NAME.set(tight(mission.label), mission.id);
    ALL.push({ id: mission.id, label: mission.label, key: tight(mission.label) });
  }
}
function missionOf(name) {
  const key = tight(name.replace(/아님|^no_?|_?no$/gi, ''));
  if (!key) return null;
  if (BY_NAME.has(key)) return BY_NAME.get(key);
  // 앞 두 글자 이상이 겹치고 후보가 하나뿐일 때만 받아들인다
  for (let len = Math.min(key.length, 6); len >= 2; len -= 1) {
    const head = key.slice(0, len);
    const hit = ALL.filter((m) => m.key.startsWith(head));
    if (hit.length === 1) return hit[0].id;
    if (hit.length > 1) return null;
  }
  return null;
}
const knownNames = () => ALL.filter((m) => Object.hasOwn(PHOTO_MISSIONS, m.id)).map((m) => m.label).join(', ');

const argv = process.argv.slice(2);
const flags = {};
const positional = [];
for (let at = 0; at < argv.length; at += 1) {
  if (argv[at].startsWith('--')) { flags[argv[at].slice(2)] = argv[at + 1]; at += 1; }
  else positional.push(argv[at]);
}
const root = positional[0];
const repeat = Math.max(1, Number(flags.repeat ?? 1));
const forceMission = flags.as ?? null;

if (!root) {
  console.error('사진 폴더 경로를 주세요.  예:  npm run check:criteria -- "C:\\Users\\LSM\\Desktop\\개화\\검증"');
  process.exit(1);
}
if (forceMission && !Object.hasOwn(PHOTO_MISSIONS, forceMission)) {
  console.error(`--as ${forceMission}: 그런 미션이 없어요.`);
  process.exit(1);
}

const settings = getAISettings(process.env);
if (!settings.apiKey) {
  console.error('API 키가 없어요. First Step/.env.local에 OPENAI_API_KEY나 OPENROUTER_API_KEY를 넣어 주세요.');
  process.exit(1);
}

// 앱이 올리기 전에 하는 것과 같은 처리. 긴 변을 1280px로 줄이고 메타데이터를 지운다
async function toDataUrl(path) {
  const jpeg = await sharp(path).rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

const skipped = new Set();

// 폴더를 훑어 사진마다 {경로, 미션, 통과해야 하나}를 만든다
async function collect(dir, inherited) {
  const found = [];
  for (const name of (await readdir(dir)).sort()) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) {
      found.push(...await collect(path, missionOf(name) ?? inherited));
      continue;
    }
    if (!EXT.has(extname(name).toLowerCase())) continue;
    const id = forceMission ?? missionOf(basename(name, extname(name)).split('__')[0]) ?? inherited;
    if (!id) { skipped.add(basename(dir)); continue; }
    if (!Object.hasOwn(PHOTO_MISSIONS, id)) { skipped.add(`${basename(dir)} (AI 판정이 없는 미션)`); continue; }
    const negative = /아님|no/i.test(dir) || /아님|__no|_no_/i.test(name);
    found.push({ path, label: `${basename(dir)}/${name}`, id, shouldPass: forceMission ? false : !negative });
  }
  return found;
}

async function main() {
  const jobs = await collect(root, missionOf(basename(root)));
  if (skipped.size) {
    console.log('이 폴더들은 미션 이름과 맞지 않아서 건너뛰었어요:');
    for (const name of skipped) console.log(`  · ${name}`);
    console.log(`폴더 이름을 미션 이름으로 바꿔 주세요. 쓸 수 있는 이름: ${knownNames()}\n`);
  }
  if (!jobs.length) { console.error(`${root} 안에서 볼 사진을 못 찾았어요.`); process.exit(1); }

  console.log(`${jobs.length}장 × ${repeat}회 = ${jobs.length * repeat}번 호출 (${settings.provider} / ${settings.model})\n`);

  const rows = [];
  let done = 0;
  const queue = [...jobs];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const job = queue.shift();
      const image = await toDataUrl(job.path);
      const verdicts = [];
      for (let run = 0; run < repeat; run += 1) {
        try { verdicts.push((await judgePhoto(image, job.id, settings)).verdict); }
        catch (cause) { verdicts.push(`오류:${cause.code ?? cause.name}`); }
      }
      rows.push({ ...job, verdicts });
      done += 1;
      process.stdout.write(`\r진행 ${done}/${jobs.length}`);
    }
  }));
  process.stdout.write('\r                    \r');
  rows.sort((a, b) => a.label.localeCompare(b.label));

  const allPass = (row) => row.verdicts.every((v) => v === 'accepted');
  const anyPass = (row) => row.verdicts.some((v) => v === 'accepted');

  console.log('사진별 결과');
  for (const row of rows) {
    const mark = allPass(row) ? (row.shouldPass ? '통과  ' : '샘    ')
      : anyPass(row) ? '흔들림'
      : row.shouldPass ? '막힘  ' : '걸러냄';
    console.log(`  ${mark}  ${row.label.padEnd(46)} ${row.verdicts.join(' ')}`);
  }

  console.log('\n미션별 정리');
  const groups = new Map();
  for (const row of rows) {
    const key = forceMission ? `${row.id} (교차)` : row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const [id, group] of groups) {
    const positives = group.filter((row) => row.shouldPass);
    const negatives = group.filter((row) => !row.shouldPass);
    const blocked = positives.filter((row) => !allPass(row));
    const leaked = negatives.filter(anyPass);
    const wobbly = group.filter((row) => new Set(row.verdicts).size > 1);
    const parts = [];
    if (positives.length) parts.push(`오거부 ${blocked.length}/${positives.length} (${((blocked.length / positives.length) * 100).toFixed(0)}%)`);
    if (negatives.length) parts.push(`샘 ${leaked.length}/${negatives.length}`);
    if (repeat > 1) parts.push(`흔들림 ${wobbly.length}장`);
    console.log(`  ${id.padEnd(16)} ${parts.join('   ')}`);
    for (const row of blocked) console.log(`      막힘: ${row.label} → ${row.verdicts.join(' ')}`);
    for (const row of leaked) console.log(`      샘:   ${row.label} → ${row.verdicts.join(' ')}`);
  }

  const out = join(root, forceMission ? `_결과_as_${forceMission}.json` : '_결과.json');
  await writeFile(out, JSON.stringify({ at: new Date().toISOString(), model: settings.model, repeat, rows }, null, 2));
  console.log(`\n전체 기록: ${out}`);
}

main().catch((cause) => { console.error(cause); process.exit(1); });
