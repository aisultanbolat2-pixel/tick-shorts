---
title: Tick Animation Skill
scope: Permanent steering guide for auto-generating vertical 3D Shorts starring Tick
applies_to: tick-shorts repository
status: source-of-truth
---

# Tick Animation Skill

This is a **permanent Skill** for automatically generating vertical 3D animated
short videos in the Roblox "In This Town" visual style. Every video is a
**YouTube Short in 9:16 (1080x1920) at 30fps** and stars a single fixed hero
named **Tick**.

This document is the single source of truth. Every episode, every piece of code,
and every `storyboard.json` MUST follow the contracts defined here. When code
and this guide disagree, this guide wins and the code is a bug.

The three mandatory areas this guide defines:

1. **Pipeline architecture** — how a storyboard plus audio becomes a finished MP4.
2. **Tick's fixed appearance** — frozen so he is 100% identical in every episode.
3. **The strict `storyboard.json` format** — the contract that drives every scene.

Plus the **directing rules** every episode must obey.

---

## 1. Pipeline architecture

The pipeline turns a storyboard and an audio track into a finished vertical MP4.
It uses four tools, each with one job:

- **Node.js + Three.js (WebGL)** — builds the 3D scenes and the Tick character,
  and drives the per-frame animation state (camera, action, emotion, ear motion).
- **Playwright (headless Chromium)** — hosts the WebGL canvas in a real browser
  and captures the rendered output **frame by frame as PNG files**. Headless
  Chromium is required because Three.js needs a real WebGL context.
- **Whisper (or precomputed audio timecodes)** — aligns the spoken audio to words
  so subtitles appear **word by word** in sync with the voice. If Whisper is not
  available, per-word timecodes may be supplied directly alongside the audio.
- **FFmpeg** — muxes the PNG sequence with the audio track and burns in the
  dynamic word-by-word subtitles, producing the final MP4 at **1080x1920 @ 30fps**.

> Rule: the language is **frozen to English (`en`)** and is **non-overridable**.
> This applies to all three language-bearing stages, with no exceptions and no
> per-episode override:
>
> - **(a) Voice-over / audio narration** — the spoken audio track MUST be in
>   English (`en`).
> - **(b) Whisper transcription / alignment** — Whisper MUST be forced to
>   language `en`. Never rely on auto-detection; pass `en` explicitly so word
>   timecodes always align against English. Precomputed per-word timecodes
>   supplied instead of Whisper MUST likewise be English (`en`).
> - **(c) On-screen word-by-word subtitles** — the burned-in subtitles are
>   English (`en`).
>
> English is canon here just like Tick's frozen appearance: code, config, or an
> episode that uses any other language is a bug, not an allowed variation.

### Data flow

```
storyboard.json + audio
        |
        |  (per scene: location, cameraPreset, tickAction, tickEmotion, subtitleText, sfx)
        v
Three.js scene + Tick  --rendered one frame at a time by-->  Playwright (headless Chromium)
        |
        v
PNG sequence  ->  output/<episode>/frame_00000.png, frame_00001.png, ...
        |
        |  + audio track
        |  + word-by-word subtitles (Whisper / audio timecodes)
        v
FFmpeg mux (1080x1920 @ 30fps)
        |
        v
output/<episode>/final.mp4
```

In short: **`storyboard.json` + audio → per-frame Three.js render via Playwright
→ PNG sequence → FFmpeg mux (audio + word-by-word subtitles) →
`output/<episode>/final.mp4`.**

### Timing math

- Frame rate is fixed at **30fps**, so frame index `= round(timeSeconds * 30)`.
- Each scene lasts **1.5–2.5 seconds** (see directing rules), which is 45–75 frames.
- Scene `startTime`/`endTime` in the storyboard are in seconds and must be
  consecutive and non-overlapping across the whole episode.

---

## 2. Tick's fixed appearance

The hero is named **Tick**. His look is frozen and must never drift between
episodes. The canon below is implemented exactly in `src/character/Tick.js`
(geometry, colors) and `src/character/face.js` (2D face).

### Build and materials

- **Chunky blocky Roblox-style body with rounded edges.** Every block is a
  `RoundedBoxGeometry` (from `three/addons/geometries/RoundedBoxGeometry.js`)
  with soft bevels. No sharp-edged plain boxes on Tick.
- **Matte PBR materials:** `MeshStandardMaterial`, `roughness: 0.75`,
  `metalness: 0`.
- **Every Tick mesh has `castShadow = true` and `receiveShadow = true`.**
- Orientation: Tick faces +Z, feet at `y = 0`, ~3.6 units tall without ears.
  "Left/right" below means **from the viewer's point of view** when looking at
  Tick's face.

### Canon details

| Part | Canon |
| --- | --- |
| Hoodie | Bright orange **`#FF5A00`**. |
| Sleeve cuffs | **Black ribbed** cuffs (`#111113` with vertical ribs). |
| Waistband | **Orange ribbed** band at the bottom of the hoodie. |
| Chest logo | Large **black circle** centred on the chest with a **white pause symbol `‖`** (two vertical white bars) in the middle. |
| Hood | Volumetric orange hood wrapped around the head with a puffy rim framing the face and a darker inner lining. |
| Bunny ears | Two ears on the hood, orange outside, **peach inner part `#FFB074`**. The **left ear stands straight up**; the **right ear is asymmetrically bent down** (upper half folded outward/downward). |
| Hair | Dark (`#2A1B14`) messy hair / fringe sticking out from under the hood over the forehead and at the temples. |
| Skin | Warm skin tone `#F3B98C`. |
| Face (2D Canvas decal) | **Bright turquoise eyes (`#19D3C5`) with white highlights**, thick dark brows, **light freckles on both cheeks**, and a **confident one-sided smirk** as the default (neutral) expression. |
| Pants | Black cargo pants **`#1C1C1E`** with bulky side patch pockets with flaps on the thighs. |
| Sneakers | Chunky: **white sole, white toe cap and white laces**, **orange upper and tongue**, **black side panels**. |

### Hard-coded as one reusable module

Tick's appearance is hard-coded as a **single reusable module** so he looks
**100% identical in every episode**:

```
src/character/Tick.js   # geometry + frozen TICK_COLORS / TICK_DIMENSIONS
src/character/face.js   # 2D Canvas face, frozen FACE_COLORS, all 5 emotions
```

The frozen constants (`TICK_COLORS`, `TICK_DIMENSIONS`, `FACE_COLORS`) are the
canon. Nothing per-episode may override them. The module API:

- `createTick(THREE, { RoundedBoxGeometry })` returns
  `{ group, setEmotion, update, getEmotion }`, where `group` is a `THREE.Group`.
  It throws if `RoundedBoxGeometry` is not passed in, so Tick can never be built
  with a different geometry.
- `setEmotion(emotion)` swaps the 2D face texture to match `tickEmotion`
  (`neutral`, `happy`, `scared`, `angry`, `surprised`).
- `update(dt, { action })` advances animation. Both ears have a light springy
  sway at all times (a gentle idle sway) that gets bigger and faster while Tick
  moves. The folded tip of the right ear lags and flops a little more. The
  springs use fixed 1/240 s sub-steps, so a frame always renders the same pose.

> Rule: never recolor, resize, or re-model Tick inside an episode. If Tick needs
> to change, change the frozen constants in `src/character/Tick.js` /
> `src/character/face.js` once, and every episode inherits it.

### Scene look (canon set, `src/scene/buildScene.js`)

- Renderer: `configureRenderer(THREE, renderer)` enables
  `renderer.shadowMap.enabled = true` with `THREE.PCFSoftShadowMap`, ACES
  filmic tone mapping and sRGB output. Call it before rendering.
- Lighting: a `DirectionalLight` sun that casts soft shadows, a
  `HemisphereLight` (sky/ground) and a cool rim light. Light atmospheric fog
  (`THREE.FogExp2`).
- Sky: a vertical gradient sky dome (deep blue at the top, pale blue at the
  horizon, matching the fog color).
- Set: a small 3D town street with asphalt and road markings (dashed yellow
  center line, white edge lines, a zebra crossing), a sidewalk with a curb,
  colorful blocky houses with stepped roofs, windows and doors, a street lamp
  and blocky trees.
- Default camera (`wide_establish`): a 3/4 view from slightly to the side and
  slightly below head height, so Tick's 3D volume and the street perspective
  read immediately.

---

## 3. Strict `storyboard.json` format

`storyboard.json` is an **array of scenes**. Each scene lasts **1.5–2.5 seconds**.
Every scene MUST contain exactly these fields:

| Field          | Type   | Rules                                                                                     |
| -------------- | ------ | ----------------------------------------------------------------------------------------- |
| `startTime`    | number | Seconds. Start of the scene. Consecutive with the previous scene's `endTime`.             |
| `endTime`      | number | Seconds. `endTime - startTime` must be between **1.5 and 2.5**.                           |
| `location`     | string | Name of the set/environment for the scene.                                                |
| `cameraPreset` | enum   | One of: `snap_zoom`, `wide_establish`, `over_shoulder`, `dutch_angle`, `close_up`.        |
| `tickAction`   | enum   | One of: `idle`, `walk`, `run`, `talk`, `shocked`, `sneak`, `jump`.                        |
| `tickEmotion`  | enum   | One of: `neutral`, `happy`, `scared`, `angry`, `surprised`.                               |
| `subtitleText` | string | The line spoken in this scene, **written in English (`en`)**. Rendered word by word in sync with the audio. |
| `sfx`          | string | Sound effect cue for the scene. Use `""` (empty string) for none.                         |

### Version-2 episodes

An episode may instead be an object with `"version": 2` (see
`episodes/ep_02/storyboard.json` and `validateEpisode` in
`src/storyboard/schema.js`). Its `shots` array keeps every field and rule above
and may add `camera`, `tick`, `effects`, `review`, `shadowFocus`,
`shadowRadius` and `note`. The episode also declares `duration`, `lighting`,
`events` and `locations` with their cast. The GLB Tick
(`assets/characters/tick.glb`) is the approved hero. Only animation, facial
acting and lighting may change, never his model. `cameraPreset` additionally
allows `orbit`, `push_in` and `tracking`.

### Allowed enum values (exact)

- **`cameraPreset`**: `snap_zoom`, `wide_establish`, `over_shoulder`, `dutch_angle`, `close_up`
- **`tickAction`**: `idle`, `walk`, `run`, `talk`, `shocked`, `sneak`, `jump`
- **`tickEmotion`**: `neutral`, `happy`, `scared`, `angry`, `surprised`

Any value outside these lists is invalid and will fail `npm run validate`.

> Rule: every `subtitleText` value MUST be written in **English (`en`)**. The
> language lock from section 1 is frozen and non-overridable, so a non-English
> line in any scene is invalid regardless of what any code or episode prefers.

### Concrete example (`episodes/ep_01/storyboard.json`)

```json
[
  {
    "startTime": 0.0,
    "endTime": 2.0,
    "location": "town_square",
    "cameraPreset": "wide_establish",
    "tickAction": "idle",
    "tickEmotion": "neutral",
    "subtitleText": "Another quiet morning in this town.",
    "sfx": "ambient_birds"
  },
  {
    "startTime": 2.0,
    "endTime": 4.0,
    "location": "town_square",
    "cameraPreset": "snap_zoom",
    "tickAction": "shocked",
    "tickEmotion": "surprised",
    "subtitleText": "Wait... what is that?!",
    "sfx": "whoosh"
  },
  {
    "startTime": 4.0,
    "endTime": 5.8,
    "location": "back_alley",
    "cameraPreset": "over_shoulder",
    "tickAction": "sneak",
    "tickEmotion": "scared",
    "subtitleText": "Okay, stay quiet, stay low.",
    "sfx": "tiptoe"
  },
  {
    "startTime": 5.8,
    "endTime": 7.9,
    "location": "back_alley",
    "cameraPreset": "dutch_angle",
    "tickAction": "run",
    "tickEmotion": "scared",
    "subtitleText": "Nope, nope, running now!",
    "sfx": "footsteps_fast"
  },
  {
    "startTime": 7.9,
    "endTime": 10.0,
    "location": "rooftop",
    "cameraPreset": "close_up",
    "tickAction": "talk",
    "tickEmotion": "happy",
    "subtitleText": "And that is how Tick saved the day.",
    "sfx": ""
  }
]
```

Notice every scene is 1.5–2.5s long, the time ranges are consecutive and
non-overlapping, and every enum value is drawn from the allowed lists above.

---

## 4. Directing rules

Every episode MUST follow these rules. They are what give the output the fast,
expressive "In This Town" feel.

1. **Change the camera angle every 1.5–2.5 seconds.** This is enforced by the
   scene length: each scene is 1.5–2.5s and should pick a `cameraPreset` that
   differs from the previous scene. Never hold one angle across multiple scenes.

2. **Expressive 2D facial animation.** Tick's face is a flat 2D layer on the
   front of the head. Map `tickEmotion` directly to that face layer (face
   texture / UV swap) via `Tick.setEmotion(tickEmotion)`:

   | `tickEmotion` | Face expression              |
   | ------------- | ---------------------------- |
   | `neutral`     | calm, relaxed                |
   | `happy`       | smile, bright eyes           |
   | `scared`      | wide eyes, worried mouth     |
   | `angry`       | furrowed brows, tight mouth  |
   | `surprised`   | raised brows, open mouth     |

3. **Subtle bunny-ear bob/sway while moving.** When `tickAction` is a movement
   action (`walk`, `run`, `sneak`), the bunny ears on the hood bob and sway
   subtly in time with the motion (faster/bigger for `run`, slow and small for
   `sneak`). When Tick is not moving (`idle`, `talk`, `shocked`, `jump`), the
   ears keep only a gentle springy idle sway. This is driven by `Tick.update(dt, { action })`.

---

## Project layout and commands

The repository is organized as:

```
src/                     # pipeline code (ES modules)
  character/Tick.js      # frozen Tick appearance + setEmotion()/update()
  scene/buildScene.js    # builds the Three.js scene from a storyboard scene
  render/scene.html      # WebGL canvas page loaded by Playwright
  render/renderFrame.js  # renders one frame to PNG
  storyboard/schema.js   # storyboard.json schema (enum values above)
  validate.js            # offline ESM + storyboard schema check
assets/                  # audio, images, fonts shared across episodes
episodes/
  ep_01/
    storyboard.json      # the scene array for episode 1
output/                  # rendered PNG frames + final.mp4 (gitignored)
  <episode>/
    frame_00000.png ...
    final.mp4
```

Commands later code provides:

- **`npm run render:frame`** — render a single frame to a PNG, e.g.
  `npm run render:frame -- --episode ep_01 --frame 0` writes
  `output/ep_01/frame_00000.png`. Requires `three`, `@playwright/test`, and
  headless Chromium.
- **`npm run validate`** — offline check (ESM syntax + `storyboard.json` schema
  against the enum values in this guide). Runs without three/playwright/chromium,
  so it is the go-to check when rendering dependencies are unavailable.

---

## 5. Episode production (Part 2 onward)

Production is driven by `episodes/<ep>/storyboard.json` plus the voice file.
New episodes should only need a storyboard, a script and a voice.

### Storyboard additions (version 2)

- `actors`: episode-level performances on GLB rigs (`rig: "tick"` or a key of
  `rigs`, e.g. `"twin": { "symbol": "play" }` for the double). Keys use
  absolute time: `action`, `expression`, `lookX/lookY` (eyes, live even when
  frozen), `pose` + `poseWeight`, `sit`, `ikR/ikL` + `ikRTarget` (`chest`),
  `ikRPress`, `glow`, `pupilScale`, `position`, `heading`. `paths` walk Tick
  along ground polylines with planted feet. `freezeAt` freezes the body (only
  the eyes move). `palmStar` shows the blue star on a palm. `visible` windows.
- Cast NPCs accept `keys` (`pose`, `mood`, `headYaw`, `headPitch`, `heading`,
  `position`), `paths` (constant speed walks), `blinks`, `visible`, `clock:
  "real"`, and props can be held with `holdBy`.
- `events`: `timeFreeze` and `timeResume` (`startFrozen` starts frozen);
  `origin` aims the pulse at an actor's chest; `"pulse": false`, `"sfx": false`.
- Shots: `look: "recording"` (phone camcorder look + REC UI), `feed` (show
  another moment on a prop screen), `hide` (per-shot cheat), and episode-level
  `clearOccluders` hides small set props between camera and target.
- `narration.lines` (draft starts) and `narration.anchors` pin story beats to
  spoken words; `audio.cues` place procedural sound effects.

### Voice to final video

1. Paste the script (`episodes/<ep>/script.md`) into ElevenLabs, export.
2. Commit the file as `episodes/<ep>/voice.mp3` (or `.wav`).
3. The `Render Episode` workflow aligns words with faster-whisper (language
   forced to `en`), retimes the storyboard to the voice (`tools/retime.mjs`),
   renders in parallel shards, builds word-by-word subtitles and the mix
   (`src/audio/build.js`), and burns/muxes the final MP4 with FFmpeg.

Framing rule for 9:16: two characters side by side rarely fit; stage them in
depth (one near, one far) or use singles. Check with `node tools/framecheck.mjs <ep>`.
