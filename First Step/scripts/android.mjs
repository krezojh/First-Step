// The native wrapper is isolated from the Vite package and generated with Capacitor.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wrapper = join(root, 'android-wrapper');
const native = join(wrapper, 'android');
const www = join(wrapper, 'www');
const dist = join(root, 'dist');
const windows = process.platform === 'win32';

function run(command, args, cwd = wrapper) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: windows });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(command + ' failed (exit ' + result.status + ')');
}
function npm(script) { run('npm', ['run', script]); }

// The generated Android project is not in Git, so permissions the web app needs are added on every sync.
// CAMERA: photo missions open the rear camera (getUserMedia) inside the WebView; Capacitor asks the user at runtime.
// The camera feature is optional so devices without a camera can still install and upload photos instead.
const NATIVE_PERMISSIONS = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
];
function ensurePermissions() {
  const manifestPath = join(native, 'app', 'src', 'main', 'AndroidManifest.xml');
  let manifest = readFileSync(manifestPath, 'utf8');
  const missing = NATIVE_PERMISSIONS.filter(line => !manifest.includes(line.match(/android:name="([^"]+)"/)[1]));
  if (!missing.length) return;
  manifest = manifest.replace('</manifest>', missing.map(line => '    ' + line).join('\n') + '\n</manifest>');
  writeFileSync(manifestPath, manifest);
  console.log('Added to AndroidManifest.xml: ' + missing.length + ' camera entries.');
}

function sync() {
  if (!existsSync(join(wrapper, 'node_modules', '@capacitor', 'cli'))) {
    throw new Error('Run npm run android:setup first.');
  }
  if (!existsSync(join(dist, 'index.html'))) throw new Error('Run npm run build first.');
  rmSync(www, { recursive: true, force: true });
  mkdirSync(www, { recursive: true });
  cpSync(dist, www, { recursive: true });
  if (!existsSync(native)) npm('add:android');
  npm('sync:android');
  ensurePermissions();
  const assets = join(native, 'app', 'src', 'main', 'assets');
  const plugins = JSON.parse(readFileSync(join(assets, 'capacitor.plugins.json'), 'utf8'));
  if (!plugins.some(plugin => plugin.pkg === '@capacitor/local-notifications')) {
    throw new Error('LocalNotifications was not registered in the Android project.');
  }
  console.log('Android web assets and LocalNotifications are synchronized.');
}

try {
  const action = process.argv[2];
  if (action === 'sync') sync();
  else if (action === 'open') npm('open:android');
  else if (action === 'apk') {
    run(windows ? 'gradlew.bat' : './gradlew', ['assembleDebug'], native);
    const output = join(native, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
    if (!existsSync(output)) throw new Error('Gradle did not produce the expected debug APK.');
    console.log(output);
  } else throw new Error('Expected sync, open, or apk.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
