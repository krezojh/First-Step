// First Step's selected CC0 BGM is distributed as a ZIP by OpenGameArt.
// This installer extracts only its OGG track, without adding dependencies or
// executing arbitrary files from the downloaded archive.
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const SOURCE = 'https://opengameart.org/sites/default/files/forest_whisper_theme.zip';
const DESTINATION = fileURLToPath(new URL('../public/audio/forest-whisper-theme.ogg', import.meta.url));

export function extractOgg(zip) {
  // Read the central directory instead of trusting local ZIP headers; archives
  // using data descriptors leave compressed lengths unset in local headers.
  let end = -1;
  for (let cursor = zip.length - 22; cursor >= Math.max(0, zip.length - 65557); cursor -= 1) {
    if (zip.readUInt32LE(cursor) === 0x06054b50) { end = cursor; break; }
  }
  if (end < 0) throw new Error('ZIP central directory is missing');
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('ZIP central directory is corrupt');
    }
    const method = zip.readUInt16LE(offset + 10);
    const compressedLength = zip.readUInt32LE(offset + 20);
    const uncompressedLength = zip.readUInt32LE(offset + 24);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!/\.ogg$/i.test(name)) continue;
    if (uncompressedLength > 12_000_000 || compressedLength > 12_000_000) {
      throw new Error('Unexpectedly large audio file');
    }
    if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('ZIP audio entry is corrupt');
    }
    const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    if (start + compressedLength > zip.length) throw new Error('ZIP audio data is truncated');
    const input = zip.subarray(start, start + compressedLength);
    const audio = method === 0 ? input : method === 8 ? inflateRawSync(input) : null;
    if (!audio || audio.length !== uncompressedLength || audio.toString('ascii', 0, 4) !== 'OggS') {
      throw new Error('ZIP does not contain a valid OGG audio file');
    }
    return audio;
  }
  throw new Error('No OGG track was found in the source archive');
}

async function install() {
  if (existsSync(DESTINATION) && statSync(DESTINATION).size > 10_000) return;
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`Audio download failed: HTTP ${response.status}`);
  const zip = Buffer.from(await response.arrayBuffer());
  if (zip.length > 30_000_000) throw new Error('Audio archive is unexpectedly large');
  const audio = extractOgg(zip);
  mkdirSync(dirname(DESTINATION), { recursive: true });
  const tempFile = `${DESTINATION}.tmp`;
  writeFileSync(tempFile, audio);
  renameSync(tempFile, DESTINATION);
  console.log('First Step: Forest Whisper Theme installed (CC0).');
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isCli) {
  install().catch(error => {
    console.warn(`First Step music unavailable: ${error.message}`);
    console.warn('Retry with: npm run sound:install');
    if (!process.argv.includes('--optional')) process.exitCode = 1;
  });
}
