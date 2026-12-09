# Audio assets

## Bell effects

The six WAVs in `effects/` are included unchanged from the user-approved
`first_step_bell_effects.zip`, originally generated for First Step in ChatGPT.
They are synthesized bell/singing-bowl sounds, not edits of third-party recordings.
The archive did not contain a separate license document.

All six files are PCM WAV, stereo, 44,100 Hz, 16-bit. Their existing gain and
fade-outs are preserved; playback volume is 1.0.

| Trigger | File | Duration | SHA-256 |
| --- | --- | --- | --- |
| Button click | `effects/01-click.wav` | 0.34 s | `ae3e956d503df63f62d56f3b4af58ec6da099ce39ab0d0e8fe0f66db89ea834e` |
| Water | `effects/02-water.wav` | 0.99 s | `9142623f7c8bed7525dd61bb6b94b843513dd437c02caf45762b06c724f927ea` |
| Air | `effects/03-air.wav` | 1.42 s | `6a9c851a993f5a8d0079d3190b92e1c984bf3fc00ab8b42f1c32cb1f91e2f54b` |
| Soil | `effects/04-soil.wav` | 1.28 s | `ece73d9d2bb57db4df5a66a8b51088a15124d89a7f3457bcf129e8531fd983f5` |
| Sun | `effects/05-sun.wav` | 1.52 s | `5893c108c74cca75418227c6063b7ff42d27a6f9a06e364eeca69d39a3c2e66f` |
| Flower growth | `effects/06-growth.wav` | 2.65 s | `31c687fa77614e52f0a182a272d93dff28e2ce3cd153e54f9641564a8eeecfad` |

`src/useSoundscape.js` preloads these local files and creates an independent
playback voice for each existing trigger, including overlapping clicks/rewards.
Turning effects off stops active voices; completion, playback failure and unmount
release them. Music and effects keep their independent device preferences
(`first-step:music-enabled`, `first-step:effects-enabled`). No external audio
service or Web Audio synthesis is needed for effects.

Vite copies all six files to `dist/audio/effects/`. URLs respect the deployment
base path. Run `npm run test:soundscape` to check decoding, playback and settings.

## Meditation end birdsong

- File: `effects/07-bird.wav`, played once when the 1-minute meditation ends.
- Source: "Bird Whistling, Single, Robin, A.wav" by InspectorJ (www.jshaw.co.uk) of Freesound.org — https://freesound.org/s/416529/
- License: Creative Commons Attribution 4.0 — https://creativecommons.org/licenses/by/4.0/
- Changes: trimmed to the single call (0.85–4.40 s of the original), 50 ms fade-in and 450 ms fade-out added, converted from 24-bit to 16-bit PCM WAV, stereo, 44,100 Hz. Duration 3.55 s.
- SHA-256: `d2798a17ce9484cfb89864b210461d4309645a1fabfa4d69d6843858dd65e086`
- Attribution is shown in the app under 나 → 환경 설정 → 소리.
- `src/gentleSound.js` decodes it with Web Audio when the meditation starts and falls back to a two-tone chime if it cannot load.

## Background music

### Preferred track

- Title: The Tree of Life - Fantasy RPG
- Music by geoffharvey (Geoff Harvey)
- Source: https://pixabay.com/music/ambient-the-tree-of-life-fantasy-rpg-392751/
- License: Pixabay Content License — https://pixabay.com/service/license-summary/
- File: `geoffharvey-the-tree-of-life-fantasy-rpg-392751.mp3`
- Vite includes the MP3 in `dist/audio/`. The app plays it when background music is enabled and switches to the fallback if the MP3 fails to load or decode.

### Fallback track

**Forest Whisper Theme**

- File: `forest-whisper-theme.ogg`
- Music by Cleyton Kauffman: https://soundcloud.com/cleytonkauffman
- Source: https://opengameart.org/content/forest-whisper-theme
- License: CC0 1.0 Universal — https://creativecommons.org/publicdomain/zero/1.0/
- Original archive: https://opengameart.org/sites/default/files/forest_whisper_theme.zip
- Original entry: `Forest Whisper Theme/Forest Whisper.ogg`
- Included unchanged: Ogg Vorbis, stereo, 44,100 Hz, approximately 82 seconds, 2,001,071 bytes.
- SHA-256: `995d13d3bb050066c607730a9f637cc7c38f0678512efab89b9e0322a803c283`

This file is tracked in Git and copied by Vite to `dist/audio/` during builds.
No separate music download is needed to run or build the app.
