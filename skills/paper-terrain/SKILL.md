---
name: paper-terrain
description: >-
  Turn any town, neighborhood, or city block into a 3D sculpted museum-plaster historical map
  experience — both a static-hostable interactive 3D Explorer (with an optional local Director
  Studio) and a multi-aspect (1:1, 16:9, 4:3, 9:16) 1440p documentary video with 48 kHz analog-tape
  drone audio — using zero API keys, zero npm/pip installs, and 100% open USGS terrain + maps.
---

# Paper Terrain (`paper-terrain`)

Transform any place into a tactile **3D sculpted terrain + historical map crossfade** experience — a pure static **3D Web Explorer** with a near-aerial **3D Museum Gallery Home Screen**, an optional local **Video Studio** (`/?edit=1`), and a **1440p documentary MP4** — portable across macOS and Linux with **zero `npm`/`pip` installs and zero API keys**.

## Requirements & Package
- **System tools**: `node` (v18+), `google-chrome` / `chromium`, `ffmpeg`, `python3` (stdlib), `curl`.
- **Where places live**: `docs/places/<slug>/story.json` + `docs/places/<slug>/assets/` (`meta.json`, `terrarium_{0..2}_{0..2}.png`, `layers/historical/usgs_*.webp`), registered in `docs/places.json`.
- **`resources/`**:
  - `explorer.html`: Static 3D Explorer (desktop + responsive `100dvh` mobile) with unified Swiss monospace breadcrumb (`PAPER TERRAIN / CITY ⌄`), persistent 3D archival museum Place Card in front of the slab, engraved floor scale bar, `Tilt-Shift` & `High Resolution` settings popover, `?` About popover, borderless floating bottom dock with Play/Pause resume + Rewind + `1×` Pacing popover, and zero-flash SPA navigation.
  - `home.js`: Scalable 3D Museum Gallery on `/` (Row & 4-across overhead Grid with touch scroll/swipe) over an unbroken matte G3 Dove Grey studio floor, physical 3D museum placard cards, sink-and-emerge transitions, persistent in-memory preview cache, and CDN-resilient streaming (`Promise.allSettled` + retries).
  - `flight.js`: Shared C∞ flight choreographer + 6-sample terrain sightline clearance (`findClearView`), weighted front/sides azimuth spectrum with 1–2 hero reverse angles, slow living opening push-in, gentle closing deceleration, and global `1×` pacing store.
  - `editor.js`: Browser **Export** mode (`?edit=1`, desktop only) with letterboxed `1:1 | 16:9 | 4:3 | 9:16` WYSIWYG stage, `[ Camera | 3D Path ]` visualizer, non-destructive `Places` master toggle & checklist, `Save`/`Revert`, and 1-click **Render MP4**.
  - `browser_render.js`: Deterministic offline in-browser WebCodecs H.264 + `OfflineAudioContext` 48 kHz AAC MP4 exporter (`mp4-muxer`) with minimalist floating decade-tick timeline rail (dynamic dashed breaks for large empty gaps, smoothstep caption-synced playhead, clean finale fade-out).
  - `audio.js`: Native Web Audio engine + `renderOfflineAudio()` mirroring `generate_audio.py` 1:1.
  - `viewer.html`, `vendor/` (Three.js r170 + `mp4-muxer`); typography loads `Google Sans` + `Google Sans Code` via Google Fonts.
- **`scripts/`**: `studio.mjs` (local Explorer + Export + `/api/render`), `batch_export.mjs` (zero-dep headless batch 1440p MP4 exporter matching browser Export 1:1 + optional `--drive-folder`), `build_previews.mjs` (`512px` WebP + `64×64` DEM preview generator), `render.mjs`, `generate_audio.py`.

## Core Visual, Scale, Elevation & Research Principles
1. **3-Tier Canonical Scale Standard**: Always snap tiles to one of three architectural model scales (`halfKm` = `2.5 | 5.0 | 7.5`):
   - **Tier 1 — `5 × 5 km` (`halfKm: 2.5`)**: Dense urban harbors & neighborhoods (e.g., Red Hook, Chelsea).
   - **Tier 2 — `10 × 10 km` (`halfKm: 5.0`, Default)**: Towns & classic city cores (e.g., Westport, Concord, Carlisle, East Brunswick, San Francisco, Boston, Paris, Honolulu).
   - **Tier 3 — `15 × 15 km` (`halfKm: 7.5`)**: Epic geological landscapes & National Parks (e.g., Grand Canyon, Yosemite, Mt. St. Helens, Crater Lake, Acadia).
2. **Pure Physical Elevation (Zero Per-City Fudging)**:
   - Sculpt `200×200` terrain from **hydro-flattened USGS 3DEP Bare-Earth LiDAR** (`colorSpaceConversion: 'none'`).
   - All renderers (`explorer.html`, `home.js`, `viewer.html`) compute height from a single pure **`5.0×` physical vertical-exaggeration formula** with a smooth `tanh` soft cap (`H_CAP = SLAB_SIZE * 0.135`) for future alpine/canyon terrains. **Never** add custom `maxElevScale` overrides in `story.json`.
3. **Authentic Maps + Matte G3 Dove Grey Studio**:
   - Crossfade `2048×2048` `EPSG:3857` historical USGS topographic maps (`Map_Scale <= 65000` so pre-war `1:31,680` New England sheets are captured) into **untouched raw modern USGS *US Topo*** (graded non-destructively at runtime in GLSL). Always display real years (e.g. `2026`), never `"Today"`.
   - **Matte G3 Dove Grey Studio**: Seamless `#D4D1CB → #B8B5AF` matte tabletop, closed sculpted `0.26` 18-sheet archival paper-stack skirt (`shadow.bias = 0`, `normalBias = 0.02`, zero glass reflections), and a discrete grey engraved scale bar flat on the floor beside the lower-right edge.
   - **Canonical Hero Thumbnail Pose (`--thumb`)**: Symmetrical `elev: 56°`, `azim: 0°`, `dist: 24.2`, `fov: 32.5`, zero UI/captions.
4. **Research, Editorial Voice & Place Curation**:
   - **50-Year Horizon**: Drop events older than `earliest_map_year - 50` (keep date ranges whose end year is within 50 years, e.g., `1819–1882`).
   - **Spatial Coverage & Accurate Pinning**: Center the tile on the named town/neighborhood and anchor the core story there, but spread pins across **all four quadrants** within `[-halfKm * 0.88, +halfKm * 0.88]` (keeping pins off the outer clipped edge). Every pin's `(xKm, zKm)` must correspond to a real, verified geographic coordinate on the map—never floating town-wide trivia.
   - **Dry, Place-Anchored, Action-First Captions**: Curate **10–25 Explorer dots** (`explorePlaces`) and **6–8 video milestones** (`historicalEvents`), each a concise 4–8 word present-tense sentence (`[Subject] [verb] [specific place].`) with no separate title vs. subtitle.
   - **Fact-Verify Before Writing `story.json`**: Run 1–2 batched `search_web` queries (6–8 landmarks per query) confirming exact **opening/completion years**—never rely on memory for local parks, preserves, bridges, or rural towns. Never nudge a date to fill an empty decade on the timeline; if a milestone's exact year cannot be verified, drop it (**10–12 verified dots beat 16 padded ones**).
   - **Tone & Selection**: Favor local institutions, craft, conservation, and adaptive reuse; describe infrastructure neutrally (never editorializing/negative); avoid recent big-box retailers or megacorp HQs (historical industrial factories like 1898 Nabisco are great); include natural disasters only when they notably reshaped the physical landscape (e.g., 1938 Hurricane).
5. **Continuous Zero-Cut Flight Path & Captions**:
   - **Flight Curve (`flightPath`)**: Monotone C¹ Hermite spline smoothed with a 7-tap C∞ Gaussian gimbal filter — symmetrical overhead-to-3D opening descent (`azim = 0°`), unpredictable 3-phrase organic flight (`high_overhead` `89.4°`, `low_swerve` `24°`, `mid_orbit` `52°`), era crossfades during elevated sweeps, and symmetrical finale pullback.
   - **3D Captions (`holo3d`)**: Borderless smoked glass (`rgba(14,14,16,0.52)`), hairline stem (`r=0.0022`), small white dot (`r=0.010`), `~3.8s` default window (`3.55s` linger, adjustable via Studio `Pacing`) with smooth `0.55s` fade-out & spotlight lift.
6. **Deterministic `(lat, lon)` Generative Audio**:
   - `SHA-256(lat, lon)` deterministically selects 1 of 12 chromatic major keys, 1 of 8 diatonic progressions (`I, ii, iii, IV, V, vi`), and 1 of 6 diatonic pentatonic melodic contours for caption typing chimes.
   - **Drone Bed (Studio & MP4 only)**: 5-voice detuned analog-tape drone with `~2.8s` breathing gaps between chords, staggered upper-voice releases, slow `~11.8s` (`~8 dB`) breathing swell, and low-passed tape feedback.
   - **Foreground Chimes (Explore, Studio & MP4)**: Warm wooden/kalimba chimes with a subtle `0.31s / 0.43s` (`28%` `1100 Hz` LPF feedback @ `9.5%` wet) ethereal room tail. Explore plays chimes/clicks only (no drone).

## Workflow
1. **Research**: Verify real `(lat, lon)` coordinates and historical USGS map years; author `docs/places/<slug>/story.json` following the editorial & 50-year horizon rules above.
2. **Fetch Open Data & Build Home Previews**: Export 3×3 hydro-flattened USGS 3DEP LiDAR DEM (`elevation.nationalmap.gov`) + `meta.json` + `EPSG:3857` historical USGS (`historical1.arcgis.com`, `Map_Scale <= 65000`) & modern *US Topo* (`basemap.nationalmap.gov`), then run `node <skillDir>/scripts/build_previews.mjs --places-dir docs/places --places-json docs/places.json` to generate `512px` `preview_map.webp` + `64×64` `preview_dem.png` and register `<slug>` in `docs/places.json`.
3. **Explore & Direct (`localhost:4173`)**:
   ```bash
   node <skillDir>/scripts/studio.mjs --places-dir docs/places --port 4173
   ```
   - `/` — 3D Museum Gallery Home Screen (clicking any tile or card transitions seamlessly to `/?place=<slug>`).
   - `/?place=<slug>&edit=1` — Local Video Studio (`Pacing`, `Places` toggle & checklist, `3D Path` visualizer, `Save`/`Revert`, 1-click **Render MP4**).
4. **CLI Batch Export (exact browser Export look)**:
   ```bash
   node <skillDir>/scripts/batch_export.mjs --out renders/YYYY-MM-DD --aspect 1:1 --res 1440 --places <slug>
   # Or render all registered places: --all [--skip-existing] [--drive-folder <FOLDER_ID>]
   ```
