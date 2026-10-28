# First flower discovery

After the existing signup, email verification, and environment survey, a user without a saved flower sees **마음에 드는 색을 찾아볼까요?**. They photograph a nearby color without choosing a flower first. A confident result offers the corresponding seed; **씨앗 받고 키우기** saves it to the account before opening the existing garden at its seed stage. The existing **나 → 꽃 바꾸기** remains available and preserves the mounted garden and resources.

## Local color analysis

- Central **40% of width and 40% of height**, i.e. 16% of image area. The preview rectangle matches this region, including portrait/landscape images. Crop before sampling; longest crop side is at most 160 pixels. Nearest-neighbor sampling avoids blending different hues into a false third color.
- RGB → HSV per pixel. Ignore alpha < 250, saturation < 0.30, and value < 0.18.
- Red: hue 340–360 or 0–20 → `anemone` (아네모네).
- Green: hue 80–160 → `daisy` (데이지, existing `bellis` image frames).
- Blue: hue 200–260 → `crocus` (크로커스).
- Other saturated hues remain in the histogram denominator, so yellow/orange/cyan/purple cannot inflate RGB dominance.
- Require ≥64 visible samples, ≥50% opaque coverage, ≥20% usable chromatic pixels, ≥60% dominant hue, and ≥25 percentage points above the runner-up (including `other`). All conditions must hold. Confidence is the minimum quality metric, not a calibrated probability.
- Low color coverage, unsupported hues, or ambiguous mixtures show gentle recapture guidance. Invalid/corrupt/empty/over-20MB files cannot grant a seed. Supported formats: JPEG, PNG, WebP.

The capture input uses the same `capture="environment"` pattern as existing photo missions. On a supported mobile browser it requests the rear camera; desktop browsers may offer a file picker ([MDN capture reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/capture)). Cropping uses the source-rectangle form of [Canvas drawImage](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage). A cancelled picker leaves the previous analysis intact. No color photo is passed into the AI mission endpoint, mission history, IndexedDB, localStorage, or Supabase. Blob URLs are revoked on replacement, failure, and unmount. The operating system camera may retain a photo according to its own settings.

## Account storage and compatibility

Apply `supabase/migrations/202610280001_first_flower.sql` after the two existing migrations. `user_flowers.user_id` is the primary key. `claim_first_flower` inserts once and returns the existing record on retries/concurrent calls. RLS restricts reads/writes to `auth.uid()`; only `flower_id` can be updated after insertion. Acquisition metadata is immutable to the authenticated role. No service key is needed in the frontend.

The server record is authoritative. An account-scoped local metadata cache permits revisiting a known flower offline. A failed lookup without a cache offers retry/signout and never treats the failure as an empty account. Save failures retain the analyzed result and offer retry. Successful remote saves survive local storage quota errors.

Before authentication replaces local onboarding data, the old global flower and its known owner are captured once. Only that owner can migrate the choice; unowned choices are not assigned to new accounts. Original global keys remain untouched. Garden animation timers now use an account-specific key; a new seed cannot inherit another user's timer. Existing later growth rules and their reload behavior are unchanged.

## Verification

Run `npm test`, `npm run build`, and `npm run lint`. New tests cover HSV mapping, ROI, low saturation/darkness, unsupported colors, mixtures, malformed input, account isolation, legacy migration, save errors, and repository payloads.

`scripts/verify-first-flower.cjs` exercises the real UI, Canvas analysis, Supabase client/repository, and garden in headless Chromium with an isolated mocked database. Set `PLAYWRIGHT_MODULE` to a Playwright test module path and optionally `CHROME_PATH` to a Chromium executable, then run `node scripts/verify-first-flower.cjs`. Output is written under the OS temporary directory; `FLOWER_VERIFY_OUTPUT` can override it. This test does not contact the real Supabase project. Live database migration/RLS and physical-device camera permission/orientation still need deployment/device verification.
