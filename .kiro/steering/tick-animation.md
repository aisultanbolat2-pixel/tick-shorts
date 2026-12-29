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
episodes.

- **Blocky / voxel 3D character** (Roblox "In This Town" style).
- Wears an **orange hooded hoodie**.
- The hood has **bunny ears** on top.
- A flat **2D face layer** on the front of the head that changes expression
  (see directing rules).

### Hard-coded as one reusable module

Tick's appearance is hard-coded as a **single reusable module** so he looks
**100% identical in every episode**. That module lives at:

```
src/character/Tick.js
```

It exposes **frozen color and dimension constants** (e.g. the orange hoodie
color, head/body/ear dimensions, hood geometry). These constants are the canon.
Nothing per-episode may override them. The module returns a `THREE.Group` via a
factory/class and exposes:

- `setEmotion(emotion)` — swaps the 2D face layer to match `tickEmotion`.
- `update(dt, isMoving)` — advances animation, including the bunny-ear bob/sway
  while Tick is moving.

> Rule: never recolor, resize, or re-model Tick inside an episode. If Tick needs
> to change, change the frozen constants in `src/character/Tick.js` once, and
> every episode inherits it.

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
   ears rest. This is driven by `Tick.update(dt, isMoving)`.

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
