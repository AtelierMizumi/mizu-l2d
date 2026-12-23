# Live2D interaction: the game's rules (spec and plan, 2026-12-23)

Replaces PARITY-SPEC P0-2 ("a click switches at once") and the trigger semantics of `triggers.js`, `state.js` and
`params.js`. Owner decision 2026-12-23: behave like the game. Reference: the decompiled client scripts in
AzurLaneTools/AzurLaneLuaScripts, `EN/view/ship/live2dpainting.lua` (`P`) and `live2ddrag.lua` (`D`). The repository
has no licence: read it, never copy or commit it.

## Design
One pure module, `web/engine/game.js`: `createGame({ drags, host })`. No PIXI, DOM, timers or `Date`.

    host: play(action) -> bool (false: the model has no such motion)   setIdle(index)   getParam(name) -> number
    game: press(part, x, y) move(x, y) release(x, y) cancel()         y grows upwards, as in Unity
          step(dtMs, { reactPos, motion: { group, normalized } })
          finish()            the action motion ended
          play(action)        head/body/special and menus: same gate as a zone
          hint(zone)          null | 'click' | 'hold' | 'drag'
          values()            [{ name, value, mode }] to write after every motion update
          state()             { idleIndex, playing, action, enable, ignore }
          reset()

## Rules and where they come from
| Rule | Lua | Old engine |
|---|---|---|
| An action is refused while one plays, unless the zone has `focus` | P:324 | cut the running one |
| `enable`/`ignore` are global action-name lists installed after a zone fires | P applyActiveData | the zone's own condition |
| An absent list keeps the previous one, `[]` clears it | P applyActiveData | both `[]` |
| `idle` is applied as soon as the action starts; `repeatFlag` allows re-applying the same one | D onEventCallback | same, `repeatFlag` ignored |
| Empty action still applies its data | P slot19 | ignored |
| `revertIdle` resets the zone's parameter when the idle index changes | D updateStateData | a pose to go back to |
| `down` fires on press, otherwise on a release within 0.5 s and 30 px | D checkClickAction | guessed from drag-ability |
| A held press blocks every other action | D setAbleWithFlag | not modelled |
| Hold types need the value or time the data states | D updateTrigger | approximate |
| Extend rules (type 12) watch `lo < v <= hi` and override the lists | D checkActionInExtendFlag | inclusive, lists only |
| Parameters ease linearly over `smooth` | live2dextend CustomSmoothValue | exponential |
| `mode` 2 adds to the motion's value, otherwise it overrides | P GenerateData | read as "drag on y" |
| Listeners: change mode 1 adds, 2 sets; apply bands pick the idle | D onListenerEvent | approximated |
| Saved state is restored per skin | P loadLive2dData | not done (still not) |

## Deliberate differences
- A click fires on the release itself; the game waits 0.1 s more.
- Hit testing is the viewer's mesh test: the game's lives in C# and is not readable. So is the end of a motion.
- No gyroscope: gyro parameters stay at 0.
- A zone gets a hint only if using it now would do something.
- Zones sharing one parameter (11 skins): the one used last writes it. The game's component order is not readable.
- A zone that clicks and drags is hinted as a click while it can fire, as a drag otherwise.
- `offsetCircle` dragging (one zone) and saved state per skin are not done.
- The viewer's ▶ hint and "tap empty space to advance" are removed: the game has neither.

## Unknown until compared with the game
Which drawable wins when parts overlap, when exactly a motion counts as finished, drag sensitivity at this window size.

## Plan
1. `tests/unit/engine/game.test.mjs`, red, one test per row above; then `web/engine/game.js`.
2. Wire `web/main.js` to it; remove `triggers.js`, `state.js`, `params.js` and their tests and probes' old hooks.
3. `scripts/sweep-interactions.mjs`: drive every skin through the pure engine; fail on a hint that does nothing or a
   state with no way out.
4. Browser check on gaoxiong_7, antu_2, benningdun_2, wuqi_3; update PARITY-SPEC and STATUS; local commits.
