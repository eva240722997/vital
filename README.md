# Vital

[![CI](https://github.com/eva240722997/vital/actions/workflows/ci.yml/badge.svg)](https://github.com/eva240722997/vital/actions/workflows/ci.yml)
![Node.js 20+](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![Capacitor 7](https://img.shields.io/badge/Capacitor-7-119EFF?logo=capacitor&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**A local-first health and fitness tracker. One vanilla-JS codebase ships as a self-hosted PWA *and* as native
Android and iOS apps.** All data stays on your own devices; nothing touches a third-party cloud unless you opt in to
AI meal estimation (off by default).

Vital turns an evidence-based training and lifestyle program into daily, trackable actions: strength training with
auto-progression, runs and rides (GPS and Bluetooth smart trainer), guided circuits, sleep, nutrition with **AI photo
calorie estimation**, hydration, breathing practice and habit streaks — with hand-rolled SVG charts for every
trend. *Screenshots show made-up demo data (`npm run demo`).*

| Today | Nutrition | Plan | Stats |
|---|---|---|---|
| ![Today: activity rings, run and trainer shortcuts](docs/screenshots/today.png) | ![Nutrition targets and macros](docs/screenshots/nutrition.png) | ![The 1-year plan, back-flare switch and weekly split](docs/screenshots/plan.png) | ![Weight trend and strength milestones](docs/screenshots/stats.png) |

## Why it's interesting engineering

- **Near-zero-dependency backend.** The server is a single-file Node.js HTTP server — no Express; the only npm
  package it loads is the official Anthropic SDK, and only for the AI endpoint. Static SPA hosting, a JSON
  persistence API with rolling snapshots, and an AI proxy in ~400 lines.
- **Conflict-safe, local-first sync.** Phone and desktop share one dataset without ever clobbering each other:
  - every write carries the last-synced server stamp (`baseUpdatedAt`); the server rejects stale writes with
    **409 + current state** (optimistic concurrency);
  - the client resolves conflicts with a **field-level merge** (per-day log union; a day both sides touched is merged
    per section by edit time) and retries once;
  - clients adopt the server's authoritative timestamp after each flush, and offline edits use **monotonic stamps**,
    so clock skew between devices can't silently discard data;
  - edits are flushed with `keepalive` on `visibilitychange`/`pagehide`, and a foregrounded app re-syncs before
    writing.
- **One codebase, three targets.** The same `public/` SPA runs as a LAN PWA and as a **Capacitor 7 Android and iOS
  app**. A small no-bundler bridge (`public/js/native.js`) degrades to no-ops on the web and, in the apps, adds
  durable native storage (Preferences mirror), a configurable sync server, status-bar theming, hardware-back
  handling, real camera capture, and native plugins (Java / Swift) for background GPS tracking with spoken progress.
- **Schema-stable LLM output.** Food photos and descriptions are analyzed by a vision LLM through a **forced tool
  call / structured output** (`record_nutrition`) against a JSON Schema — no prompt-and-pray parsing — then
  normalized and sanitized client- and server-side. Estimates cover macros plus a tiered set of 23 micronutrients
  with per-field confidence.
- **Pure, tested domain logic.** Training progression, ride/FTP math, GPS distance/pace/splits, breathing sessions and
  the rehab program are pure functions with `node:test` suites (91 tests, run in GitHub Actions).
- **Defense in depth for a LAN app.** CORS restricted to an explicit app-shell origin allowlist,
  path-traversal-safe static serving, XSS-hardened rendering of any server-supplied value, atomic writes with
  temp-file rename, payload size caps and request timeouts.
- **No chart library.** Activity rings, line/bar charts, GitHub-style contribution graphs and sparklines are
  generated as raw SVG strings (~200 lines), theme-aware via CSS variables.

## Training program

The **Today** tab tells you exactly what to do today, from a 4-day home-gym split (pull-up bar, dip bars, Roman
chair, dumbbells) plus two cardio days a week:

| Mon | Tue | Wed | Thu | Fri | Sat | Sun |
|---|---|---|---|---|---|---|
| Upper A (push) | Lower A + Core A | Easy run 6 km | Upper B (pull) | Lower B + Core B | Long run / tempo | Rest |

- **Two logging modes in one session.** Loadable moves are logged as load × reps; holds (wall sit, knee-extension /
  heel-press / hip-abduction holds, plank, side plank) run as timers. Rest timers start automatically after each set.
- **Isometric leg days.** The lower body is trained with holds, so the program suits a back that doesn't tolerate
  squats, lunges or hinges (for example lumbar stenosis or a disc injury). Lower A is wall sit · Nordic curl ·
  hip-abduction hold · two-leg calf raise; Lower B is a seated knee-extension hold against a strap · wall sit · supine
  heel-press hold · hip-abduction hold · calf raise. Dose follows the isometric-training literature: sustained 20–30 s
  pushes at about 70–80 % effort, wall sits of 45–75 s, knees near 90° so the muscle works long.
- **Auto-progression** (`public/js/training.js`, pure functions, `npm test`): double progression per exercise slot,
  driven by the logged reps and one effort tap (Easy / Just right / To failure). Top of the rep range adds load.
  Inside the range adds reps. Missing the range twice backs off ~10 %. When the equipment caps the load (e.g. 20 lb
  dumbbells, no dip belt), it moves up a technique ladder (3 s eccentric → 2 s pause → 1½ reps) before suggesting an
  upgrade. Holds progress by seconds, then load, then their own ladder of harder versions. Every 6th week is a
  deload, and a red recovery day (e.g. from a WHOOP) trims a set and freezes the load.
- **Spine-aware exercise choices.** Nothing in the plan extends the back or lifts a leg, and core work is
  anti-extension with the feet on the floor. Moves taken out stay in the library flagged `retired`, so old logs still
  count, and a test asserts none of them is a slot, a swap option or a flare stand-in. Every exercise that can load
  the lumbar spine carries `risk` tags (axial load, extension, loaded flexion, side-bend / rotation, load hung on the
  body, weight-bearing hold).
- **Back-flare mode.** One switch on **Today / Plan**. While it is on, every risk-tagged move leaves the plan: it is
  swapped for a lying / seated stand-in, kept without its added load, or skipped. Cardio days become a 10–20 min easy
  ride or short walks, and a flexion-biased **Relief routine** appears. A daily 0–10 pain score plus a leg-symptom tap
  give a pain-monitoring traffic light, suggest when to switch it off (3 calm days) and when to see a doctor. After a
  flare, each spine-loading move returns in two steps: unloaded with one set fewer, then its pre-flare load.
- **Body check-in** (weekly): 7-day average weight plus waist / chest / arm. In a lean gain the target is
  +0.1–0.2 kg/week. Two flat weeks add 150 kcal; gaining too fast, or the waist outgrowing chest and arm, takes some
  back. Run days add their energy cost as carbs.
- **GPS runs and rides, Strava-style** (`public/js/run-core.js` + `run-ui.js`, Android `RunTrackerService`, iOS
  `RunTrackerPlugin.swift`): it records the route, distance, time, current / average pace, km splits and elevation
  gain. The native apps keep recording with the screen off and announce progress by voice. The session is
  checkpointed so a killed app can be recovered. Routes are drawn from the device's own points, with no map service.
- **Indoor trainer rides** (`public/js/ride-*.js`): Bluetooth FTMS smart trainers and heart-rate straps, ERG-mode
  workouts (Zone 2, tempo, Zone 5 intervals, ramp FTP test), Zwift-style ± intensity, NP / IF / TSS, and an Android
  floating ride bar that keeps going behind other apps.
- **Stats:** weight trend, girths, weekly sets per muscle, easy-run pace, running km / best efforts / recent routes,
  and strength milestones shown as "added load you could do for N reps".

## Guided breathing and meditation

The **Mindfulness / Breathing** card on Today opens a guided session instead of a check box
(`public/js/mind-core.js`, pure functions + `mind-ui.js`):

- **Five practices:** slow breathing (4 s in / 6 s out), box breathing, 4-7-8, breath awareness with an interval bell,
  and a ten-part body scan, from 3 to 30 minutes.
- **Followable with eyes closed.** A circle grows on the in-breath and shrinks on the out-breath, with rising and
  falling tones, matching vibration on Android, and bells for each phase. The screen stays on.
- **Minutes, not a tick.** Time is credited as it is earned and paused whenever the app is hidden; the day is done
  once it reaches the daily goal. **Stats** shows the streak, this week's minutes and a contribution graph.

## Rehab program

A clinician-prescribed home program, shipped with a sample lumbar-disc prescription (`public/js/rx-core.js`, pure
functions + `rx-ui.js`):

- **The prescription as written:** prone press-ups and a kneeling psoas stretch twice a day; cat-cow and thoracic
  rotation once a day; glute bridge, clam, fire hydrant and hip alphabet five days a week. "Upcoming" moves stay
  locked until the clinician clears them.
- **Guided or by hand.** Picked moves run through the shared circuit timer, each at its own dose, or are logged with
  −/+. The Today card counts today's sessions and the week's activation days.
- **Symptom direction.** The sheet asks for the day's pain 0–10 and whether leg symptoms moved toward the back (good)
  or down the leg (stop, call the clinician).
- **Guide → Rehab program · Lumbar disc** holds daily back-care instructions, red flags, and where the prescription
  and the training plan's spine rules disagree — questions to take to the clinician.

## Tendon exercise demos (3D)

Every move in the **Tendon rehab** circuit has an animated how-to (`public/js/tendon-demo/`, Three.js 0.160 vendored
as `public/vendor/three.module.min.js`):

- **What they show.** A mannequin does each move on real equipment (step, bench, band, cable tower, pull-up bar),
  with a close-up camera on the working joint. The target tendon is one highlighted line that follows the bones it
  joins and brightens under load; equipment shows the effort (the ball squashes, the weight stack lifts).
- **Where it shows.** On the session screen under the move's name, following the current move (the next one during
  rest); **Hide demo** hides it. Drag to orbit, tap to pause.
- **Cheap when closed.** The module and three.js load on first use. Only one demo is mounted at a time, its WebGL
  context is released when the view changes, it pauses offscreen, and it shows one still frame under reduced motion.
- **Adding a move.** Each demo is one data file in `exercises/` (`NN-<id>.js`, listed in `exercises/index.js`): a
  start pose, keyframes, pins, IK targets, camera, equipment and tendon paths, found by the exercise id.

## Architecture

```mermaid
flowchart LR
    subgraph Phone["Android / iOS app (Capacitor)"]
        A[SPA WebView] --> N[native.js bridge]
        N --> P[(Preferences\ndurable store)]
        N --> LS[(localStorage)]
    end
    subgraph Desktop["Any browser (PWA)"]
        B[SPA] --> LS2[(localStorage)]
    end
    subgraph Host["Self-hosted server (LAN)"]
        S[server.js\nzero-dep Node] --> D[(data.json\natomic writes)]
        S --> X[OpenAI-compatible\nor Anthropic endpoint]
        X --> C[Vision LLM]
    end
    A -- "PUT /api/data + baseUpdatedAt\n409 → merge → retry" --> S
    B -- same protocol --> S
    A -- "POST /api/analyze-food" --> S
    A -. "optional direct AI mode\n(key kept on the phone)" .-> M[(Cloud model API)]
```

## Run it

```bash
npm run demo            # made-up six-week dataset in demo-data/, then http://localhost:9999
node server.js          # your own data → http://localhost:9999 (LAN URL printed for your phone)
npm test                # 91 tests, Node 20+
```

No install step for the app itself. Data persists to `data/data.json` (git-ignored); the server keeps a daily
snapshot in `data/backups/` (60 days) plus a `-preshrink` copy before any write that drops logged days, so a bad push
is recoverable.

### Android app

```bash
npm install             # Capacitor tooling
npm run ship            # cap sync + gradle build + signer check + in-place install on the attached phone
```

Requires JDK 21 + Android SDK (platform 35). The app runs **standalone** (data on-device) or syncs with your server:
**Me → Data sync** → enter the server's LAN URL.

**Keeping the phone's data across updates.** Android accepts an update only when it is signed with the *same* key as
the installed app; anything else forces an uninstall, which deletes every log stored on the phone. So every variant
is signed with one project key kept **outside the repo** (`VITAL_KEYSTORE`, `VITAL_KEYSTORE_PASS`, `VITAL_KEY_ALIAS`,
`VITAL_KEY_PASS` in `~/.gradle/gradle.properties`), the build refuses to run without it, and `npm run ship` refuses to
install when the APK's signer differs from the installed app's, snapshots the phone's data first, and verifies it
afterwards. Every build gets its own `versionCode` (UTC `yyMMddHH`) and a `versionName` carrying the git sha.

### iOS app

```bash
npm install             # Capacitor tooling (incl. @capacitor/ios; Swift packages, no CocoaPods)
npm run ios             # cap sync + simulator build + install + launch on an iPhone simulator
npm run ios -- device   # signed build installed in place on the connected iPhone
```

Requires Xcode with the iOS platform. For a device, pick your team under App → Signing & Capabilities (or
`export VITAL_IOS_TEAM=<team id>`) and turn on Settings → Privacy & Security → Developer Mode. The in-app plugins
(`KeepAwakePlugin.swift`, `RunTrackerPlugin.swift`) keep the same JS contract as the Android ones; GPS runs keep
recording with the screen locked through When-In-Use background location.

### AI nutrition (optional)

Meal photos and typed descriptions are estimated with a fixed output shape (`public/js/nutrition-ai.js`, shared by
the app and the server). Two ways to wire it:

- **Direct from the device** — no server needed. **Me → AI food estimates** → pick a provider and enter an API key.
  The key stays on that device (not in the synced data, the Android backup, or the ship-script snapshots).
  - **Claude** (default `claude-sonnet-5-5`): `public/js/claude-ai.js` calls the Messages API through the official
    Anthropic SDK, vendored as one browser script (`npm run vendor:anthropic`), with structured outputs.
  - **OpenAI-compatible** endpoints: a forced function call on Chat Completions.
- **Through the server**, so no cloud key lives on the phone:

| Env var | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | `anthropic` | `anthropic` = Messages API with structured outputs · `openai` = OpenAI-compatible Chat Completions |
| `AI_BASE_URL` | `http://127.0.0.1:8317` | base URL of a local proxy or a provider |
| `AI_API_KEY` | — | API key |
| `AI_MODEL` | `claude-sonnet-5-5` | model id |
| `ANTHROPIC_API_KEY` | — | set alone (no `AI_BASE_URL`) to call the Claude API directly |

`/api/health` reports the provider and model in use.

## Stack

Vanilla HTML/CSS/JS · Node.js (stdlib only) · Capacitor 7 · Java / Swift native plugins · Bluetooth LE (FTMS) ·
hand-rolled SVG charts · WebAudio guided trainers · Three.js (tendon demos, loaded on demand) · PWA · `node:test` +
GitHub Actions

## Privacy

Health data is personal. Vital keeps everything on your own hardware: the browser, the phone, and (optionally) a
server on your LAN. The only outbound traffic is the optional AI meal estimation, sent either to the endpoint your
server is pointed at or straight from the device to the provider you chose. `data/`, `backups/` and `demo-data/` are
git-ignored.

> Health content is educational, not medical advice. Follow your own clinician's instructions.

## License

[MIT](LICENSE)
