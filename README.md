# tick-shorts

Pipeline that auto-generates vertical 3D "In This Town" YouTube Shorts (**9:16,
1080x1920 @ 30fps**) starring a single fixed hero named **Tick**. Scenes are
built with **Three.js**, rendered frame-by-frame by **Playwright** (headless
Chromium), and assembled into an MP4 with **FFmpeg**.

The full contract (pipeline, Tick's frozen appearance, the strict
`storyboard.json` format, and the directing rules) lives in
[`.kiro/steering/tick-animation.md`](.kiro/steering/tick-animation.md). That
guide is the source of truth; this README is the operational how-to.

## Project layout

```
src/
  character/
    Tick.js          # frozen, reusable Tick appearance + setEmotion() / update()
    face.js          # per-emotion 2D face canvas textures
  scene/
    buildScene.js    # builds a THREE.Scene + camera from one storyboard scene
  render/
    scene.html       # self-contained WebGL page; renders one frame to a canvas
    renderFrame.js   # Playwright script: capture one frame -> PNG
  storyboard/
    schema.js        # enum values + duration rule + validateStoryboard()
  validate.js        # offline ESM-syntax + storyboard-schema check (no deps)
assets/
  audio/             # voice + sfx (shared across episodes)
  fonts/             # subtitle fonts
episodes/
  ep_01/
    storyboard.json  # the scene array for episode 1
output/              # rendered PNG frames + final.mp4 (gitignored)
  <episode>/
    frame_00000.png ...
    final.mp4
```

## How `storyboard.json` drives the pipeline

`episodes/<ep>/storyboard.json` is an **array of scenes**, each **1.5-2.5s**,
consecutive and non-overlapping. Every scene has exactly these fields:

| Field          | Type   | Notes                                                                 |
| -------------- | ------ | --------------------------------------------------------------------- |
| `startTime`    | number | Seconds; first scene starts at 0, each continues the previous end.    |
| `endTime`      | number | Seconds; `endTime - startTime` is between 1.5 and 2.5.                |
| `location`     | string | Set/environment name.                                                 |
| `cameraPreset` | enum   | `snap_zoom`, `wide_establish`, `over_shoulder`, `dutch_angle`, `close_up` |
| `tickAction`   | enum   | `idle`, `walk`, `run`, `talk`, `shocked`, `sneak`, `jump`             |
| `tickEmotion`  | enum   | `neutral`, `happy`, `scared`, `angry`, `surprised`                    |
| `subtitleText` | string | The spoken line; burned in word by word in sync with the audio.       |
| `sfx`          | string | Sound-effect cue (`""` for none).                                     |

Flow: for a given frame, the render page maps `frameIndex / 30` to seconds,
finds the scene whose `[startTime, endTime)` contains that time, builds the
Three.js scene for it (camera from `cameraPreset`, Tick emotion from
`tickEmotion`, ear motion from `tickAction`), and renders one PNG. FFmpeg then
muxes the PNG sequence with the audio and word-by-word subtitles into the final
MP4.

## Install

Requires **Node.js >= 18** (tested on Node 24). Rendering needs network access
to the npm registry and Playwright's Chromium download.

```bash
npm install                      # installs three + @playwright/test
npx playwright install chromium  # downloads the headless Chromium build
```

## Tick models

- **Main:** `assets/characters/tick.glb`, driven by `src/character/TickAsset.js`
  (`loadTickTemplate()` once, then `tickFromTemplate()`; every frame is posed
  with `sample(absoluteTime, { action, emotion, actionTime, lookX })`, which
  moves arms, legs, head, eyes, brows, ears and mouth for the emotion).
- **Backup:** the procedural Tick in `src/character/Tick.js`. Render it with
  `--procedural` on either command below.

## Render a single frame

```bash
npm run render:frame -- --episode ep_01 --frame 0                # GLB Tick
npm run render:frame -- --episode ep_01 --frame 0 --procedural   # backup Tick
# writes output/ep_01/frame_00000.png / procedural_frame_00000.png
```

Add `--mode preview` for a 360x640 still. Both commands load the same render
stage, `src/render/scene.html`, served over a local HTTP server.

## Render a video

```bash
npm run render:episode -- --episode ep_01 --mode preview   # 360x640 @ 30fps
npm run render:episode -- --episode ep_01 --mode final     # 1080x1920 @ 30fps
# writes output/ep_01/ep_01_<mode>.mp4
```

`renderEpisode.js` launches Chromium once, loads the storyboard, street and
`tick.glb` once, then for each frame poses Tick and the camera from the frame's
absolute time (each storyboard `cameraPreset` has an in-shot camera move,
`CAMERA_MOVES` in `buildScene.js`). Raw RGBA frames are piped into FFmpeg's
stdin, so no PNG sequence is written. Afterwards ffprobe checks size, frame
count, frame rate and duration and the command fails on any mismatch. Options:
`--duration <sec>` (default: storyboard end), `--out <path>`, `--procedural`.
No audio or subtitles yet.

GitHub Actions: **Render Tick Video** (`.github/workflows/render-video.yml`)
runs a 10 s preview on pull requests that touch the pipeline, or manually with
episode / mode / duration inputs. It renders, probes and fully decodes the MP4,
then uploads it with a strip of one still per shot.
**Render Tick Frame** renders frame 0 with both Tick models.

## Version-2 episodes and the asset library

`episodes/ep_02/storyboard.json` uses the version-2 format: an object with
`version: 2`, `duration`, `lighting`, `events` (for example a `timeFreeze`),
`locations.<name>.cast` (props and NPCs with positions, motion and attachments)
and `shots`. Shots keep every legacy field and the 1.5-2.5 s rule, and add a
keyframed `camera` (absolute times, optional `relativeTo: "tick"` or `orbit`),
`tick` keys (action, moveAmount, expression, lookX/lookY, glow, arm pose,
blinks), `effects` and a `review` time for stills. Legacy array storyboards
such as ep_01 still render through `buildScene.js`.

- `src/scene/episodeStage.js` interprets the data. The world clock stops at a
  time freeze, while Tick stays on real time.
- `src/library/`: `assets.js` (cached GLB loading), `materials.js` (palette,
  material cache, canvas textures), `lighting.js` (presets), `props.js`,
  `npcs.js`, `effects.js`.
- `src/locations/`: compact sets: `school_street`, `ice_cream_stand`,
  `school_clock`, `basketball_court`.

Review stills (one per shot at its `review` time, plus a contact sheet):

```bash
npm run render:stills -- --episode ep_02 --mode review   # 540x960
```

The **Render Review Stills** workflow runs this on pull requests and on demand.

## Offline validation (no third-party deps)

When the npm registry / Chromium are unavailable, this runs with only the
Node.js standard library and is the go-to check:

```bash
npm run validate
```

It loads `episodes/ep_01/storyboard.json`, validates it against
`src/storyboard/schema.js` (enums + the 1.5-2.5s duration rule + consecutive,
non-overlapping times), and syntax-checks every `.js` under `src/` with
`node --check`. It prints a PASS/FAIL summary and exits non-zero on failure.

## FFmpeg assembly (1080x1920 @ 30fps, audio + word-by-word subtitles)

After rendering the PNG sequence to `output/<ep>/frame_%05d.png` and producing a
subtitle file (`.ass` or `.srt`) with per-word timing from Whisper or supplied
audio timecodes:

```bash
ffmpeg \
  -framerate 30 \
  -i output/ep_01/frame_%05d.png \
  -i assets/audio/ep_01_voice.m4a \
  -vf "scale=1080:1920:force_original_aspect_ratio=decrease,\
pad=1080:1920:(ow-iw)/2:(oh-ih)/2,\
subtitles=output/ep_01/subs.ass" \
  -c:v libx264 -pix_fmt yuv420p -profile:v high -r 30 \
  -c:a aac -b:a 192k \
  -shortest \
  output/ep_01/final.mp4
```

- `-framerate 30` + `-r 30` pin the fixed 30fps.
- The `scale`/`pad` filter guarantees the exact 1080x1920 frame.
- `subtitles=...` burns in the word-by-word captions; use an `.ass` track for
  precise per-word highlight timing.
- `-shortest` ends the video with the audio track.

## Sandbox / network constraint

This project was scaffolded in a restricted-network sandbox where it was **not
possible to install dependencies or render**:

- `npm install` against `https://registry.npmjs.org` returns **403 Forbidden**,
  so `three` and `@playwright/test` could not be installed.
- There is **no Chromium/Chrome binary** and **no FFmpeg**, so the headless
  WebGL render and the MP4 assembly could not run here.

All code is written to run correctly once those dependencies are available on a
normal machine. In the sandbox the offline path was used to verify the code:
`npm run validate` passes with zero third-party packages.
