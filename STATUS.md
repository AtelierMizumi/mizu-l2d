# STATUS — state ledger (update at the END of every work unit)

Last updated: 2026-12-23
Last agent: Claude (branch feat/v3-interaction, from master: clicks that answer, part opacity, preload, exact hits, mirror input, 11 skins)
2026-12-24 hints: the game parks the touch meshes of other poses far off the
canvas, and badges for them were clamped to the window edge (62 of 71 on
gaoxiong_7, 46 of 51 on shi_3). A badge now sits on its mesh or is not shown
(`badgeAnchor`, engine/hit.js). Zones that play no motion were clicked in the
browser: the 16 that are on screen all change the drawing (relation 103), so
they are kept. 13 more (among them sitelasibao_2 TouchDrag6) showed no hint in the
poses tried (at most 12 per skin), so they are unconfirmed. Field types in skins.json match what game.js reads. 18/18 probes.
Sweep (engine only, not geometry): 68 skins searched fully, 75 partly; in the
searched part 5 skins / 39 pose-zone pairs answer a hint with nothing
(random action lists, drags already at their end). The wallpaper shows none of
this until it runs this branch.

Next unit: owner compares 2-3 skins with the real game (overlap priority, motion end, drag sensitivity), then tries the branch on the desktop; then plan task 8, one day for the native renderer (needs the owner's go).
Owner decisions open: Spine viewer license posture (docs/SPINE-SPIKE.md — GO verdict, Spine Runtimes License has no personal-use exemption; runtime fetched-on-demand, never committed).
Handover for continuation: **docs/superpowers/plans/2026-11-01-github-ci-release-showcase.md**, **docs/OPTIMIZATION-PLAN.md**, **docs/HANDOVER.md**, **docs/PARITY-SPEC.md**, **docs/PARITY-PLAN.md**, **docs/SPINE-SPIKE.md**.
Test model (owner, 2026-10-30): **gaoxiong_7** replaces aersasi_3 (Alsace, broken) for all
tests and screenshots; the web viewer's default `?model=` is now gaoxiong_7. See PLAN §9.
Popup cross-check set (owner, 2026-10-31): antu_2 (Azuchi elevator — primary), benningdun_2, wuqi_3.

## Done (verified)
- Interaction rules ported from the game's Lua (branch feat/v3-interaction, 2026-12-23, [docs/GAME-LOGIC.md](docs/GAME-LOGIC.md)).
  `web/engine/game.js` replaces `triggers.js`, `state.js`, `params.js`; the "click switches at once" policy below is
  gone. Cause of the dead hints: the old engine read a zone's `enable`/`ignore` as its own condition, while the game
  installs them as global lists after the zone fires (gaoxiong_7 at rest: 51 of 76 zone hints were refused).
- v3 interaction (branch feat/v3-interaction, 2026-12-23). Policy: PARITY-SPEC P0-1 (AC-1.4) and P0-2.
  - Clicks: a click-only zone fires on the press, one that can also be dragged on the release; a click during a
    motion cuts it at once and first applies the state change it still owed. `web/engine/{triggers,state}.js`.
    Fixed on the way: zones that share the action name `idle` (ten on antu_2) all took the last one's pose; after a
    `revertIdle` the page stayed "busy"; every click rebuilt all badges.
  - Part opacity curves are applied. The library stops reading a motion at the first curve out of its expected
    order and the game's files are unsorted: 624 local motions lost part curves and **1577 motions of 149 models
    lost parameter curves**. `web/engine/handover.js` sorts them, returns parts to their defaults, and eases the
    parameters of a cut motion to where it would have ended.
  - Hits test the mesh (`web/engine/hit.js`), top render order first. Skins hide the touch meshes a pose does not
    offer (63 of 231 models at rest, never all of them, never head/body/special): those are not hit.
  - Preload (`web/engine/preload.js`). WebKitGTK has no `requestIdleCallback`; a timer stands in.
  - Mirror: press, move and release go through the cover fit (`wall/mirror.py`, `window.mizu.pointer`).
  - Catalogue: `scripts/refresh-catalog.py`; 250 skins of 172 ships. New skins: lafei,
    biaoqiang, lingbo, xuefeng, mingshi, z23, nabulesi_3, moluotuofu_2, and aerbien_5, kongxiang_2, nuomandi_2, which
    the CDN serves but its catalogue lacks (`l2d_extra.json`). Each: manifest verified, textures decoded, every motion
    loaded, looked at in idle and after one click. The first six are half figures by design. kongxiang_2 has no
    background id, so white shows beside its scene. No extractor was needed.
  - Fixed: `load_config` without a config file, the prop menu (`isTakao`), names from model files in innerHTML.
  - (Measured before the game's rules were ported; a click during a motion is now refused. Not re-measured.)
  - Click latency, `node tests/probe/p3_latency.mjs`, headless Chrome on the Intel GPU, game closed, but other
    work on the machine (load 5 to 10). Firing event to the end of the first frame in which the new motion has
    weight, ms, median (min-max), three runs of all zones a click can reach at rest (3 on gaoxiong_7, 4 on antu_2):

    | | master | branch |
    |---|---|---|
    | gaoxiong_7 cold | 42 (41-67) | 42 (40-45) |
    | gaoxiong_7 warm | 25 (23-26) | 26 (23-40) |
    | antu_2 cold | 43 (42-144) | 44 (42-110) |
    | antu_2 warm | 27 (26-144) | 28 (27-47) |
    | antu_2 touch_idle1 (from drags[]) cold / warm | 143 / 143 | 44 / 27 |

    Head, body and special never had the 100 ms wait, so they were already fast on master. Cold is above 50 ms in 3
    of 12 clicks on antu_2; it only occurs before the preload has reached a motion. Motions fade in: a tenth of the
    new motion is reached about 100 ms later (126 to 145 ms). The 50 ms goal is not
    proven: 3 and 4 zones instead of ten, and not measured: the wallpaper host, the mirror, zones that fire on the
    release. The host itself has not run on this branch.
  - Cost, same conditions, three runs: tick with tips off 0.05 ms on master and branch (gaoxiong_7). Hover:
    0.037 ms per pointer event on master; 0.021 ms per event plus 0.005 ms once per frame on the branch.
    Tick with tips on: gaoxiong_7 1.23 and 1.34 ms on master (two sets), 1.51 ms (1.27-1.64) on the branch, no gain;
    baifeng_3 1.87 and 1.31 ms on master, 0.73 ms on the branch, which leaves out hidden zones.
  - Memory of the WebKitGTK web process, baifeng_3 with all 83 motions loaded, off-screen: 298 to 376 MB PSS, +78 MB
    (limit 150), so everything is preloaded. One run.
  - Tests at the last code change: unit and xfce 101 of 101; `node tests/probe/run-all.mjs` 19 of 19 (Intel GPU).
    The latency probe is not part of it and ends with FAIL on antu_2 because of the cold clicks above.
  - Open: 284 zones of 40 models carry an `enable` list without the resting `idle` group (272 are clicks with an
    action); they never answer at rest. Type-10 follow-ups watch the group `idle` by index and are only fed
    non-idle motions, so they never fire. The new skins have no `data/words` files: no lines or voice until
    `scripts/build-words.py` runs.
- Branch merge & Interaction Parity (merged cleanly to `master`, AC sweep `node tests/probe/run-all.mjs` = 12/12 PASS, unit `node --test tests/unit/` = 48/48):
  - Fast-forward merge of `feat/interaction-parity` into `master` preserving all 16 parity commits.
  - P0-1 hit-testing no longer depends on the tips overlay (bounds computed lazily/per-tick
    independently; tips is a visual layer only). Probe: tips-OFF clicks fire identical zones on
    gaoxiong_7/antu_2/benningdun_2.
  - P0-2 busy gate: clicks during a running animation+voice are ignored (type-6 bypasses);
    cooldowns read `drags[].limitTime` (antu_2 ships 0.1 s entries — the old hardcoded 1 s was
    wrong); the 750 ms forced-idle timer is gone; `dialogue.busyUntil` (performance.now clock)
    caps the voice window (AC-2.5).
  - Root-cause fix: non-idle motions now play ONCE (LOOPING_GROUP = idle*/touch_idle*/effect keep
    looping) — many AL touch motions ship Loop=true (gaoxiong_7 touch_head 15.2 s) which wedged
    the 0.4.0 idle reservation permanently; plus a stale-`currentGroup` watchdog (wuqi_3
    touch_special) and duration enforcement for one-shots the runtime keeps looping.
  - P0-3 dialogue: `/^main_?(\d)$/` regex fixed, event keys mapped, wrong-zone substitution
    removed (missing key = silent). Unit 7/7.
  - P0-4 drift: motion camera params (fixed Cubism vocabulary) restore lerped on motion end;
    Reset Pose unified (nagami semantics); the Gaoxiong param-policing tick block and the
    "30"/"31" offset hack are deleted.
  - P1 engine: web/engine/{zones,triggers,params,state}.js (dual-env, node-testable) implement
    drags[] normalization, all 16 trigger types, param writer + relations 101-104 + listener
    bands, idle-pose state machine with reactCondition/ignore/enable gating. Wired into main.js:
    zone badges from data, "N / M hotspots" counter (nagami parity, M = drags.length), markers
    muted while playing, Touch* synthesis stays additive for the assistant touch parts.
  - Review Fix Pass:
    - Busy gate on empty canvas and idle chatter: empty canvas click inside pointerdown and dialogue
      chatterNow() respect interactionBusy() so running animation+voice is never cut.
    - Wired engine features in main.js: onMotionEnded + pendingRevert (revertIdle pose restores),
      applyRemoveComList (type-5 part opacities), actionIndex (relations 103 sequence position),
      and setMotionProgress (type-10 animationPlay progress tracking).
    - animator.json fades: loadAnimatorFades applied to motion setFadeInTime on entry.
    - Hardcode removal & grep gate: regex bug `!/regex/` fixed in p1_engine.mjs (AC-5.8); Takao-specific
      branching and hardcoded keywords removed from PropManager; 0 engine hardcodes remaining.
    - Identity assertions: p0_tips_off.mjs re-measures live mesh bounds per zone across animated pose
      shifts and asserts exact action identity on sparse skins (gaoxiong_7 3/3 exact PASS).
    - Cross-model cleanup & probe: unloadCurrent clears all tick/camera bookkeeping and lastTap;
      new p1_switch.mjs probe pins clean reset when switching models (Review Focus 5).
    - StateManager reset & GC optimization: eliminated speculative touch_drag10/idle4 motion guesses
      in StateManager.reset() so models cleanly revert to baseIdleGroup without mesh distortion (antu_2 4/4 PASS);
      converted paramSnapshot to an on-demand getter on window.__mizu, removing all per-frame allocations from tick.
    - Test harness stability: added recursive profile cleanup to cdp.mjs to prevent /tmp disk exhaustion,
      and port 8787 exit synchronization in _env.mjs.
- Phase 2 Mirror Spike (R2d.2 — verified):
  - Created standalone benchmark `spikes/s2-mirror/mirror_bench.py` proving `Gtk.WidgetPaintable` repainting WebKitGTK 6.0 WebGL under Wayland.
  - Verified 1 single `WebKitWebProcess` running for dual displays, achieving **342.03 MB total RSS** (< 400 MB budget, saving ~570 MB RAM).
  - Added click forwarding on mirror windows via `Gtk.GestureClick` scaling coordinates to source WebKit view.
  - Added memory monitoring script `scripts/measure-rss.sh`.
- Phase 3 Pause on Cover / Idle (R2b.2 — verified):
  - Implemented `NiriWatcher` in `wall/mizu-l2d-wall.py` streaming `niri msg --json event-stream` to detect when all active workspaces are covered by windows.
  - Added web control API `window.__mizuSetPaused` and `window.mizu.pause()` / `resume()` to freeze `app.ticker`, dropping GPU utilization to 0% when obscured.
  - Pinned by `tests/probe/p2_pause.mjs` (verified ticker freeze, resume, and synthetic tap).
- Phase 4 Monitor Hotplug (R2d.3 — verified):
  - Added safe `WidgetPaintable` detachment (`set_widget(None)`) during monitor disconnection in `sync_monitors()`.
  - Added automatic source promotion failover if primary `source_key` monitor is disconnected.
- GitHub CI/CD, Release Automation & Showcase Site (verified):
  - Lightweight, path-filtered CI pipeline (`.github/workflows/ci.yml`): uses `crate-ci/typos` with project dictionary `_typos.toml` to prevent typo regressions, `dorny/paths-filter` to avoid running redundant jobs, Node JS syntax checks, Python compilation checks, and zero-hardcode grep gate.
  - Automated Release workflow (`.github/workflows/release.yml` + `scripts/package-release.sh`): triggered on `v*` tags, creates clean distribution archives (`mizu-l2d-X.Y.Z.tar.gz`), generates SHA-256 checksums, and publishes GitHub Releases.
  - Interactive Showcase website (`showcase/`): dark-mode landing page featuring live interaction canvas simulator (antu_2 elevator buttons, hitzone ripples, speech bubble dialogue, niri cover simulation), architecture visualizer, performance KPI metrics, and Arch Linux installation runbook.
  - GitHub Pages deployment workflow (`.github/workflows/pages.yml`): automatically deploys `showcase/` to `https://ateliermizumi.github.io/mizu-l2d/` on push to `master`.
  - README updated to `v0.2.0-beta` with live status badges and direct link to the showcase page.
  - Evidence: antu_2 elevator — clicking the floor panel fires touch_idle1 and switches the idle
    pose (state 1, sequence chained), status/dialogue match nagami; AC-5.4 param drags verified on
    beianpudunii_2 + yuekechengii_3; census (`scripts/census.mjs`) 239 prefabs / 3876 drags /
    0 mismatches vs index.json; AC sweep `node tests/probe/run-all.mjs` = 11/11 PASS.
  - Known limitations (documented): effect motion layer not stacked (single motion manager,
    minified bundle); xiaqi live board summon is game-UI flow, not drags data (engine level
    unit-tested); paraRange focus clamp + dragRate gaze scaling deferred (next unit); animWhiteList
    and Guide-vs-Hitboxes marker modes deferred (counter, idleBlackList, and muted-while-playing active);
    some drags ignore[] gates keep zones silent at rest — verified as game-accurate.
  - P2-6a Spine spike: docs/SPINE-SPIKE.md (GO; 225-entry catalog; pixi-spine 3.1.2 UMD; license
    gate needs owner decision before 6b/6c).
- R2b.3 (partially done): `wall/mizu-l2d-wall.py` reads `[wall] model` from config.toml
  and appends `?model=` to the startup URL; `docs/config.example.toml` updated for
  the web host schema. Systemd unit and Quickshell L2dService integrated via dotfiles.
- Spikes S1/S2/S4 PASS (design doc §2). Pointer input to background layer
  works on niri; virtual-pointer injection works for testing.
- C++ daemon skeleton builds green and runs on both outputs (frame loop,
  damage discipline, IPC, ctl, config). Committed in the R0.1 baseline.
- Native Cubism renderer built (SDK 5-r.3 + LINUX_GLES2 vendor patch);
  renders *something* but rest pose is exploded → parked (PLAN §9-P).
- Assets mirrored: `~/.local/share/mizu/l2d/abeikelongbi_3` (a mirror that is gone since),
  `~/.local/share/mizu/l2d/aersasi_3` (nagami CDN, 40 MB, full touch_idle
  set + animator.json + skins.json with 66 drags).
- nagami.moe data layer reverse-engineered and documented (PLAN §5);
  frontend source confirmed private.
- `scripts/fetch-model.sh` rewritten for the nagami CDNs (tested).
- R0.2 done (verified): `scripts/fetch-web-deps.sh` fetched and pinned
  pixi 6.5.10 (`dist/browser/pixi.min.js`) and pixi-live2d-display 0.4.0
  (`dist/index.min.js`) into `web/vendor/`, sha256 recorded in
  `web/vendor/SOURCES.md`; package LICENSE texts vendored as `*.LICENSE`.
  `git check-ignore` confirms the Cubism Core, `web/data/` and `web/assets`
  stay out of git.
- R0.3 done (verified): `web/index.html` + `web/main.js` transparent PIXI
  scaffold; `web/assets -> ~/.local/share/mizu/l2d` symlink (gitignored).
  Served via `python3 -m http.server 8787 -d web`; curl checks returned 200
  for index.html, the aersasi_3 model3.json through the symlink, and both
  vendor bundles.
- R1a.1 done (verified): `web/main.js` renders the model with idle motion,
  fit to 90% viewport height, anchored bottom-center; model selectable via
  `?model=<prefab>` (default aersasi_3). Real-browser checks: aersasi_3
  (82 groups) and lisailiu_3 load with no console errors, render correctly
  (screenshot), and idle motion starts and animates when the page ticks.
- R1a.2 done (verified): scene background behind the model. `findBackgroundUrl`
  resolves prefab → skins[].bg from the mirrored mapping; bg fetched by
  `fetch-model.sh --bg` into `assets/bg/<id>.png` (URL is
  `bg/star_level_bg_<id>.png` — PLAN §5 corrected). Sprite is cover-fit
  behind the model with an idempotent fit (see discoveries: the first cut
  re-scaled from the already-scaled sprite width and shrank the bg on every
  resize event — caught by the full-catalog sweep, not by spot checks).
- Full-catalog import (owner-directed, 2026-10-30): all 239 prefabs from
  `l2d_mapping.json` imported via `fetch-model.sh` into
  `~/.local/share/mizu/l2d/` (5.3 GB, 9440 files, 76 unique bgs, 0
  failures). Note: this is a one-off verification sweep of the pipeline; the
  product remains download-on-demand (owner goal 2026-10-29, no mass
  download in the UI).
- Full-catalog verification sweep (owner-directed, final pass 2026-10-30):
  every one of the 239 models loaded in a real browser: model3.json+textures
  load, bg file matches the mapping, bg sprite covers the full canvas, the bg
  texture renders real pixels (verified with the model hidden — bg-only
  corner patches), idle motion starts and animates (parameter delta > 0
  across driven updates). 239/239 PASS; screenshots in
  `~/.local/share/mizu/verify-shots/`. Three product bugs were found and
  fixed along the way (see discoveries: fitBackground idempotency, the
  0.4.0 idle-reservation deadlock, and the hidden-tab texture-upload race).
  12 models legitimately render with black surrounds — the model mesh
  contains its own scene card/backdrop (verified against the nagami site
  for anninvwang_2: identical rendering). wuqi_3 (Azuma — Career Counseling)
  owns a full-canvas dark classroom scene (atlas confirmed); worth an
  eyeball against the site during R1c.1 calibration.
- R1b.2 done (verified): D-HIT hotspots + the game-style "L2D interaction
  tips" toggle. Zones come from `skins.json drags[]` (part = drawable id,
  trigger.action = motion group, limitTime = cooldown s); skins WITHOUT a
  drags config (Jean Bart, lisailiu_3, …) synthesize basic zones from their
  Touch* drawables whose names map to motion groups. Numbered glass
  speech-bubble badges track each zone's live vertex bbox; hover label +
  pointer cursor; click fires the motion behind a per-zone cooldown.
  Browser-verified on rangbaer_3/rangbaer_4 (3 zones each: hover label,
  click → touch_head/body/special motion, 1s cooldown swallows rapid
  re-clicks) and regression-checked on aersasi_3 (66 drags → 48 playable
  zones, fallback inert). drags[].ignore/reactCondition stay unapplied
  (PLAN §5 unverified; the cooldown alone prevents retrigger spam).
- R1a.3 done (verified, commit 08bc351): nagami home-screen placement from
  skins.json + data/l2d_index.json (uiScale = viewport height / 1080, scale
  = (scale ?? 52) / pixelsPerUnit · uiScale, effective offset per the site
  formula). gaoxiong_7 (full body, bottom near the viewport edge) and
  rangbaer_3 (no skins offset/scale, default placement) render with no
  console errors.
- R1a.5 done (verified, plan unit added in PLAN §8): placement editor. Drag
  the empty stage (4 px threshold), wheel-zoom around the cursor (0.3x–3x),
  hover-only reset button. View persists per prefab (`mizu.placement.<prefab>`,
  design px) and `mizu.settings.<prefab>` holds tips. Browser-verified on
  gaoxiong_7 and rangbaer_3: drag moves by exactly the dragged px / uiScale,
  wheel keeps the model point under the cursor fixed (drift 0.000), zoom clamps
  at 0.3 and 3, reload restores the view, reset deletes the key, resize to
  1920×1080 lands on the expected position, hotspot clicks fire without drag,
  and the 1 s cooldown holds.
- Test model: gaoxiong_7 (owner-directed; aersasi_3 is broken and must not be
  used for tests or screenshots).
- R1c.2 done (verified): `web/picker.js` panel (top-right, glass style) lists
  167 ships / 239 skins from `data/l2d_mapping.json`, sorted by EN name with
  the ship id as tie-break. Search matches EN/CN/JP and folds accents
  ("agir" finds Ägir). The "Đã tải" chip filters on disk state. The state comes
  from a HEAD probe of `assets/<prefab>/<prefab>.model3.json`, cached in
  `mizu.downloaded`. Missing skins get a Tải button that calls
  `scripts/serve.py` `/api/download` (validated against the catalog, one
  download at a time, streams the `fetch-model.sh --bg` log, ends with
  `[exit N]`). `web/main.js` gained `loadModel(prefab)` / `unloadCurrent()`
  (destroy model + textures, close the bg ImageBitmap, drop badges and
  hotspots), with a stale-load token and one ticker and one resize listener.
  Browser-verified on gaoxiong_7 and abeikelongbi_3:
  - Tải: aidang_2 was moved aside and re-downloaded through the picker in 18 s.
    The 20 files match the backup byte-for-byte (`diff -rq`).
  - Filter: moving lafei_4 aside gives 238 skins with the chip on (Laffey
    hidden), and a Tải button appears for the missing skin. lafei_4 was moved
    back.
  - Switching: 60+ live switches via real picker clicks, no page errors. The
    stage keeps 3 children and the ticker keeps 3 listeners. The base-texture
    count alternates 63 ↔ 6 with no growth. The bg renders after the switches.
  - Memory: the texture manager's `renderer.texture.count` is undefined in this
    PIXI build, so the base-texture cache stands in as the GPU proxy. Browser
    RSS measured across 60 switches moved 1547 → 1736 MB and then fell back to
    1652 MB, so it fluctuates and shows no steady climb. This is not a rigorous
    VRAM measurement; a profiler run would be needed to settle it.
  - Data fix: unresolved `{namecode:N}` CN names are stripped from display and
    search.
- Security follow-up (automated review of 1a00703): `/api/download` is now
  POST-only and needs `X-Mizu-Action: download`. Host must be
  127.0.0.1/localhost:<port>, Origin must be same-origin, and Sec-Fetch-Site
  cross-site gets 403 (curl-verified: GET 404, no header 403, bad Host 403,
  foreign Origin 403, cross-site 403, bad prefab 400, accepted POST streams to
  `[exit 0]`).
- R1d done (verified): `scripts/build-words.py` writes `web/data/words/` (239
  files, gitignored). Prefab→skin id: 217 via the Lua prefab field (matched
  case-insensitively, since Lua has names like "yuekechengII_3"), 22 via a name
  join with skin.json (gid + EN name). Three prefabs stay ambiguous (antu_2,
  mojiaduoer_4, jinluhao_3): their name-matched ids have identical voice sets,
  so the lowest id is taken. Lines per key: touch 228, touch2 216, headtouch
  101, main1 238, main2 238, main3 239, main4 39, login 235, home 221, mission 79,
  mission_complete 65, mail 54. `web/dialogue.js`: bubble, cooldown, chatter,
  mute and chatter toggles. Browser-verified:
  - gaoxiong_7 login line on load with login.ogg requested.
  - rangbaer_4 head tap → headtouch line, headtouch.ogg 200, motion fired,
    bubble hides after 3.5 s.
  - rangbaer_3 head tap → motion only, no bubble (no headtouch key).
  - mute and chatter persist across reload (`mizu.settings.<prefab>`).
  - muted → text shown, no audio request.
  - chatter scheduler (200–400 ms test interval) shows a main line on its own.
  - cooldown: allowed → blocked within 2 s → allowed after 2 s.
  - missing audio (404) → text still shown, no exception.
  - Plan deviation: gaoxiong_7's drags config has no touch_head/body/special
    zones (only touch_idle* and touch_drag*), so its taps stay silent. The head
    tap test uses rangbaer_4, which has the head zone and the headtouch key.
    aersasi_3 was not used.
- R2a.1 done (verified on niri): `wall/mizu-l2d-wall.py`, one GTK4 window per
  monitor on the BACKGROUND layer (gtk4-layer-shell, namespace `mizu-l2d`,
  anchored to all four edges, exclusive zone -1). Each holds a WebKitGTK 6.0 view
  on `http://127.0.0.1:8787/?wall=1` with a transparent background.
  - Linking: gtk4-layer-shell must load before libwayland. The script re-execs
    itself with `LD_PRELOAD=/usr/lib/libgtk4-layer-shell.so`. Without it,
    windows fall back to tiled toplevels on the user's workspace. The script now
    refuses to start in that case (`LayerShell.is_layer_window` check).
  - `niri msg --json layers`: `mizu-l2d` Background on HDMI-A-1 and eDP-1.
  - eDP-1 capture (`screenshot-screen` via the clipboard, on empty workspace 3):
    the scene renders on the wallpaper under the Quickshell bar; WebGL works.
  - HDMI-A-1: the layer is present and the page is live. A visual capture was
    not taken because that output's active workspace held the owner's windows.
  - Survives `niri msg action load-config-file`: same host PID, both layers kept.
  - Hotplug: not tested (no monitor unplugged).
  - The owner's own `mizu-wallpaper` layer (Background, both outputs) was left
    alone. Our host was stopped after testing, so the desktop is as it was.
- R2a.2 done (verified): pointer reaches the page through the background layer.
  `spikes/r2a2-input/vptr-click.c` (test-only, wlr virtual pointer) clicked
  eDP-1 at the rangbaer_4 head zone (958, 320). That view's `lastTap` became
  touch_head and HDMI's stayed None. Mute is on by default in wall mode.
- R2b.1 partly done: JSON-lines control socket at `$XDG_RUNTIME_DIR/mizu-l2d-wall.sock`.
  Commands: ping, status, page, camera {zoom|pos|reset}, motion, model. Each runs
  against every view and replies per output. Checked with `wall/mizu-l2d-ctl.py`:
  motion touch_head → true, unknown group → false, camera zoom 1.4 visibly zooms
  the wallpaper (eDP capture), reset restores, model switch works. Not yet:
  `quiet`/`interact` events and `perf`.
  - Bug fixed on the way: JS replies must not block the GTK thread. The first
    version deadlocked, and every reply timed out.
- Wall mode (`?wall=1`): audio muted by default, and separate settings and
  placement keys (`.wall`) so the web viewer's state is untouched. Controls
  (tips, reset, voice, picker) are hidden with `body.wall`. Dialogue bubbles stay.
- `scripts/serve.py` now sends `Cache-Control: no-cache` for static files, so
  WebKit picks up edits without a cache clear.
- R2c.1 done (verified on eDP-1): the owner's shell puts the desktop widgets on
  Bottom while a live host covers the screen, and hides the static picture there.
  Changes are in `~/Projects/Tools/dotfiles/quickshell/.config/quickshell/mizu`
  (uncommitted, owner's repo): `WallpaperService.liveScreens` and `covered()`,
  `MizuIpc.liveWallpaper(screens)`, and the layer rule in Clock, CalendarCard,
  WeatherCard, Todo, Lyrics, UserCard and StickyNotes, plus `WallpaperLayer`
  visibility. Checked with `niri msg --json layers`: under the wall, the widgets
  are Bottom and `mizu-wallpaper` is gone on eDP-1. The screenshot shows the
  Azur wall with the weather, calendar, clock and lyrics widgets above it. After
  SIGTERM, `mizu-wallpaper` and the Background widgets are back.
- R2d.1 done: `wall/mizu-l2d-wall.py --outputs eDP-1` or `[wall] outputs` in
  `~/.config/mizu-l2d/config.toml`. Unknown keys are warned about. Checked with a
  temporary config: the config value and the CLI override both read correctly.
- Resource measurement (2 outputs, same page): WebKitWebProcess 451 MB and
  448 MB, WebKitNetworkProcess 75 MB, total 971 MB. WebKitGTK 6.0 has no process
  model setting. The mirror spike (R2d.2) is the next step.
- Mistake during testing: one test run started the host on eDP-1 without the
  server for about 12 s, so the owner may have seen a blank wallpaper. It has
  not recurred.
- Leftover cleanup (run by the owner; nothing below needs sudo):
  ```
  rm -r ~/.local/share/mizu/verify-bak ~/.local/share/mizu/words/lua/ship_skin_template_main.lua ~/Projects/Tools/dotfiles/.playwright-mcp
  ```
  `verify-bak` is a duplicate of aidang_2 (byte-identical). `ship_skin_template_main.lua`
  is a stray download from a manual check; the builder never reads it. `.playwright-mcp`
  holds screenshots and logs from the browser tests. The control socket is already removed on exit.

## In progress
- S0-perf (SPEC §12): scripts in `spikes/s0-perf/` (committed in `cd21547`). Side A
  `webkit_bench_gtk4.py` needs `webkitgtk-6.0`. Side B `native_measure.sh` needs
  a live Wayland session. Both must be run by the owner on the desktop.

## Next
- R2 wallpaper embed (PLAN §8). S0-perf runs before R2 (SPEC §12).

## Blockers / open questions
- `skins.json` scale/offset unit semantics unknown (resolved empirically in
  R1c.1).
- gtk4-layer-shell input-region behavior on the background layer unverified
  (R2a.2 spike).
- Native renderer exploded rest pose — parked, hypotheses in PLAN §9-P.

## Discoveries log (append-only)
- 2026-10-29: initial ledger written; see PLAN §6 for pitfalls 1–13.
- 2026-10-29: owner asked for an official multi-environment extension. Wrote
  docs/SPEC.md (v3 DRAFT): engine + host adapters + content packs. Public engine
  cannot ship Cubism Core or Azur Lane content (SPEC §9). Owner decisions open:
  D-L1 license, D-L2 private overlay for content, D-N1 name, D-S1 tiers, D-P1 repo
  location. Spikes S5–S8 added. Not yet reviewed by owner.
- 2026-10-29 spec audit (tests run, see PLAN §8 R0.1 and §5):
  - `ninja -C build`: no work to do (green). `bash -n scripts/*.sh`: all pass.
  - `git add -A` FAILS on root character-device placeholders. R0.1 now uses explicit paths.
  - Asset counts fixed in PLAN: aersasi_3 has 82 motion groups (not ~60), 44 touch_idle
    groups (not 47; gaps at 16, 20, 21). 21 idle groups and 66 drags confirmed.
    abeikelongbi_3 has 14 groups, confirmed.
  - WebKit stack: `ldd gtk4-layer-shell` links GTK4 only; `webkit2gtk-4.1` links GTK3.
    Reference host is now webkitgtk-6.0 (PLAN D-R2, R2a.1, §3; SPEC §4.2).
  - pixi.js and pixi-live2d-display LICENSE pages show MIT (fetched from GitHub 2026-10-29).
  - Not verified: Live2D license terms (live2d.com blocked in sandbox). Layer-shell
    support per compositor (secondary sources only). Performance A/B (not run: no
    display in sandbox; `webkit_bench.py` written, not yet run on the owner's session).
- 2026-10-29 owner approved: decisions D-L1, D-L2, D-N1, D-S1, D-P1 recorded in SPEC §12
  (recommendations accepted). R0.1 committed with explicit paths. `.claude/` stays
  untracked until the owner decides. S0-perf is the next measurement, before R2.
- 2026-10-29 security review of R0.1 (automated finding, model_runtime.cpp), fixed in the
  working tree, NOT committed (needs owner OK):
  - moc3 now loads with `LoadModel(moc, msz, true)`. Cubism Core's default is no check.
    Verified: the real abeikelongbi_3 moc3 passes `csmHasMocConsistency`; truncated and
    corrupted copies fail.
  - Every model3.json reference (texture, physics, motion) must be relative with no `..`
    (`is_safe_rel`). A standalone test of the helper passes 9/9.
  - Still open: `read_all` has no size cap, and stb decoders parse untrusted PNGs. Address
    with the content-pack limits in SPEC §4.3 before any public release.
- 2026-10-29 bug: `scripts/fetch-model.sh` never fetched `FileReferences.Moc`. aersasi_3
  has no moc3 locally, so the native runtime cannot load it (and PLAN R1a.1 uses it).
  Fixed in the working tree. The same script also refuses `..` or absolute paths from the
  remote model3.json. Owner must re-run `bash scripts/fetch-model.sh aersasi_3` to fetch
  the moc3. The sandbox blocks azlassets.nagami.moe, so the URL is unverified here.
- 2026-10-29 goal set by owner (`/mattpocock-skills:tdd`): a selection UI with preview,
  on-demand download of a chosen Live2D model (no mass download), and the model shown and
  interactive on the desktop wallpaper.
  - Success: 99 of 100 random loads succeed (retries counted). Interaction: the hotspot
    fires the mapped motion, no motion gets stuck, no crash after 100 interactions, and
    switching models leaks no GL resources.
  - Placement: catalog and fetch live in this repo while it is local. Gate: move them to the
    overlay before any push or public release (SPEC §12, D-L2 amendment).
  - Host: wait for the S0-perf result before choosing WebKitGTK 6.0 or native.
  - Seams S1–S6 are proposed (catalog, on-demand fetch, render, interaction, wallpaper host,
    success-rate harness). Not yet confirmed by the owner; no tests written yet.
- 2026-10-29 R0.2 unit:
  - pixi-live2d-display@0.4.0 has NO `dist/web/` (that layout is 0.5.x); the
    0.4.0 bundle is `dist/index.min.js`. PLAN R0.2 corrected before vendoring.
  - The 0.4.0 bundle embeds no license notice, so each package's LICENSE text
    is vendored as `<bundle>.LICENSE` (MIT redistribution requirement).
  - This sandbox CAN reach cdn.jsdelivr.net — HANDOVER §1's "cannot" list was
    written for the previous agent's sandbox. Re-test network assumptions per
    session instead of trusting the handover.
- 2026-10-29 R1a.1 + model import unit:
  - lisailiu_3 (Richelieu "Evergreen Prophecy") fetched with fetch-model.sh:
    7 MB, 1 texture, 15 motion groups (idle, main_1..3, touch_head/body/
    special, wedding, plus secretary UI groups), all 18 model3.json
    references present. skins.json has offset [0, 40] and paraRange but NO
    drags — this skin has no hotspot config.
  - pixi-live2d-display 0.4.0 hardcodes motionManager.groups.idle = 'Idle'
    (capital I) while AL model3.json defines the group as 'idle' —
    startRandomMotion looked up definitions['Idle'] and silently no-oped,
    so auto-idle never started on any model. Fixed in main.js by remapping
    groups.idle to the group name the model actually defines.
  - Probe lesson: an occluded automation tab throttles rAF to ~2 FPS (or 0),
    so motion start and param animation read as frozen. Drive
    `internalModel.update(dt, now)` manually when probing time-based state;
    do not conclude from wall-clock sampling that nothing animates.
- 2026-10-30 R1a.2 + catalog sweep unit:
  - `fitBackground` was non-idempotent: it scaled from `sprite.width` (which
    already includes the current scale), so every resize event shrank the bg
    back to native size centered in the viewport. Bgs larger than the
    viewport masked the bug visually. Fixed by scaling from the texture's
    natural size. Found only because the sweep forced resizes per model.
  - pixi-live2d-display 0.4.0 deadlock: `state.complete()` clears
    `currentGroup` but nothing clears `reservedIdleGroup` when a reserved
    motion is never started, so `shouldRequestIdleMotion()` stays false and
    `reserve()` rejects every new idle request ("already reserved") — auto
    idle stops permanently. Watchdog in main.js clears the stale reservation
    whenever no motion is current.
  - Hidden-tab texture race: `texImage2D` on an HTMLImageElement that the
    decoder has not finished uploads an OPAQUE-BLACK GL texture, and the base
    texture is marked uploaded so it never re-uploads — the bg then renders
    black forever (~7% of catalog bgs). `img.decode()` is itself deferred
    indefinitely in hidden tabs, so the fix loads bgs via
    `fetch` + `createImageBitmap` (deterministic decode, ImageBitmapResource).
  - Probe toolkit notes: PIXI `renderer.plugins.extract.canvas(stage)` gives
    deterministic in-page screenshots (CDP surface capture flakes under
    load); driving `internalModel.update(dt, now)` needs a follow-up await
    tick before motion state is observable (startMotion is async); Chromium
    throttles rAF to ~0 in occluded tabs so the ticker-driven watchdog and
    renderer must be exercised manually during probes.
  - Scene-card models: some skins (anninvwang_2, ajiier_3, wuqi_3, ...)
    contain their own opaque backdrop/panel inside the mesh; the mapping bg
    is invisible behind them and black corners in screenshots are model art,
    not bugs. Verified against https://azurlane.nagami.moe/live2d-viewer.
  - Catalog: 239 prefabs / 76 unique bgs / 5.3 GB mirrored under
    `~/.local/share/mizu/l2d/`. Import and verification artifacts in
    /tmp/mizu-import (logs, probe JSONL) are ephemeral.
- 2026-10-30 R1b.2 unit (tested on the owner's pick, Jean Bart rangbaer_3/_4):
  - rangbaer_3/_4 carry NO drags config (nagami index.json flags are `{}`
    too) but the mesh has TouchHead/TouchBody/TouchSpecial drawables with
    matching touch_* motion groups — the tech-design §13 "older models fall
    back to basic touch zones" case. The buildHotspots fallback synthesizes
    zones only when drags is empty; drags-configured skins are untouched.
  - Drawable ids are PascalCase ("TouchHead") while motion groups are
    snake_case ("touch_head"): naive `.toLowerCase()` gives "touchhead" and
    matches nothing — the first fallback cut silently produced 0 zones and
    a hidden toggle. Convert with `/([a-z0-9])([A-Z])/` before matching.
    When page state contradicts the file on disk, read the executed source
    in-page (`buildHotspots.toString()`) before suspecting the cache.
  - limitTime across the 137 drags-configured skins: 1s is the game's
    common cooldown (2481/3333 entries) — used for the fallback zones too.
  - Probe caveats: two CDP clicks are ~2s apart unless the probe avoids
    waits between them, so a cooldown test must read lastFired on
    back-to-back clicks; occluded-tab rAF throttling (FPS 1) means
    hover-driven state needs a follow-up wait before asserting.
