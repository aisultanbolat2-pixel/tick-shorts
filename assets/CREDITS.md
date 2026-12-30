# Asset credits

| Asset | Source | Licence |
| --- | --- | --- |
| `characters/tick.glb` | Project-owned Tick model (supplied by the repo owner, approved) | Project-owned |
| All ep_02 locations, props, NPCs and textures | Built procedurally in `src/library/` and `src/locations/` | Project-owned |

No third-party models are used yet. Add any future external GLB here with its
source URL, author and licence (it must allow commercial use) before committing
it under `assets/`. Load it with `loadGLB()` / `cloneGLB()` from
`src/library/assets.js`, which caches each file once per page.

| Subtitle font `Luckiest Guy` (downloaded in CI by `tools/fetch-fonts.sh`) | Google Fonts, Astigmatic | Apache License 2.0 |
| All sound effects and the music bed | Synthesised in `src/audio/sfx.js` | Project-owned |
