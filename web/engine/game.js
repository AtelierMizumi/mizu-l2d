// The game's Live2D interaction, as one pure module (docs/GAME-LOGIC.md).
// Re-implemented from the client's live2dpainting.lua (P) and live2ddrag.lua
// (D). No PIXI, DOM or timers: the host drives it with press/move/release/step
// and plays what it is told to. y grows upwards, as in the game.
(function (root) {
    'use strict';

    const CLICK_TYPES = new Set([2, 6, 9, 11, 15]);
    const HOLD_TYPES = new Set([3, 8]);
    // Types whose parameter the game writes every frame even without a drag.
    const LIVE_TYPES = new Set([2, 7, 8, 10, 13, 14, 15]);
    const CLICK_MOVE_PX = 30;
    const CLICK_MAX_HOLD_S = 0.5;
    const LINES = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [1, 4, 7], [2, 5, 8], [3, 6, 9], [1, 5, 9], [3, 5, 7]];

    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const paramName = (v) => (typeof v === 'string' && v && v !== 'empty' ? v : null);
    const pick = (v) => (Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v);
    const has = (list, v) => Array.isArray(list) && list.includes(v);

    // D fixParameterTargetValue
    function fix(v, range, rangeAbs, direction) {
        if (v < 0 && direction === 1) v = 0;
        else if (v > 0 && direction === 2) v = 0;
        if (rangeAbs) v = Math.abs(v);
        return Math.min(Math.max(v, range[0]), range[1]);
    }

    function createDrag(d) {
        const trigger = d.trigger && typeof d.trigger === 'object' ? d.trigger : {};
        const start = num(d.start) ?? 0;
        const smooth = num(d.smooth) ?? 0;
        const z = {
            data: d,
            part: d.part ?? null,
            label: d.part ?? null,
            param: paramName(d.param),
            trigger,
            type: trigger.type ?? null,
            range: Array.isArray(d.range) ? d.range : [0, 0],
            rangeAbs: Boolean(d.rangeAbs),
            direction: d.dragDirect ?? 0,
            start,
            smooth,
            revertSmooth: num(d.revertSmooth) ?? smooth,
            revert: num(d.revert) ?? -1,
            mode: d.mode || 1,
            limit: d.limitTime > 0 ? d.limitTime : 1,
            offsetX: num(d.offsetX) || null,
            offsetY: num(d.offsetY) || null,
            relations: (Array.isArray(d.relations) ? d.relations : [])
                .filter(r => r && paramName(r.name))
                .map(r => ({ data: r, value: num(r.start) ?? start, enable: false })),
        };
        clearDrag(z);
        return z;
    }

    function clearDrag(z) {
        Object.assign(z, {
            value: z.start, target: z.start, from: z.start, out: z.start,
            smoothTime: z.smooth, elapsed: 0,
            stamp: 0, active: false, wasActive: false, firstDown: false, firstUp: false,
            downX: 0, downY: 0, downAt: 0, upX: 0, upY: 0, upAt: 0, heldFor: 0,
            offX: z.start, offY: z.start, offTargetX: z.start, offTargetY: z.start,
            cooldown: 0, triggered: false, listIndex: 1, able: false, extend: false,
            updating: false, comOff: false, idleSeen: 0,
            toStart: null, revertReset: false, delay: 0, prepare: null,
            animApplied: false, moved: false, moveStep: 10, moveLast: null, moveNow: null,
            idleArmed: false, idleSince: null,
        });
    }

    function createGame({ drags, host }) {
        const zones = (Array.isArray(drags) ? drags : []).filter(Boolean).map(createDrag);
        let clock = 0;
        let idleIndex = 0;
        let playing = false;
        let actionName = null;
        let enable = [];
        let ignore = [];
        let able = false;
        let enableBeforeHold = [];
        let writes = 0; // orders the zones that share a parameter
        let held = []; // zones under the pointer
        const pointer = { x: 0, y: 0 };
        let result = null; // tic-tac-toe: true player won, false AI won

        // ---------- shared state ----------
        // D updateStateData: what a zone does when the idle or the playing flag changes
        function broadcast() {
            for (const z of zones) {
                if (z.idleSeen !== idleIndex) {
                    const r = z.data.revertIdle;
                    if (r === true || r === 1 || has(r, idleIndex)) {
                        setTarget(z, z.start);
                        z.offX = z.offY = z.offTargetX = z.offTargetY = z.start;
                    }
                }
                z.idleSeen = idleIndex;
                const last = z.listIndex;
                if (playing && has(z.trigger.resetIndexAction, actionName)) z.listIndex = 1;
                if (z.data.revertActionIndex && last !== z.listIndex) setTarget(z, z.start);
                if (!playing) z.triggered = false;
            }
        }

        function setPlaying(value) {
            playing = value;
            broadcast();
        }

        // D setAbleWithFlag + P EVENT_ACTION_ABLE: a held zone refuses every action
        function setAble(z, value) {
            if (z.able === value) return;
            z.able = value;
            if (able === value) return;
            able = value;
            if (value) {
                enableBeforeHold = enable;
                enable = ['none action apply'];
            } else {
                enable = enableBeforeHold;
            }
        }

        // the zone that wrote a shared parameter last (the later one by default)
        function owners() {
            const byName = new Map();
            for (const z of zones) {
                if (!z.param || z.comOff) continue;
                const other = byName.get(z.param);
                if (!other || z.stamp >= other.stamp) byName.set(z.param, z);
            }
            return byName;
        }

        function paramValue(name) {
            const owner = owners().get(name);
            return owner ? owner.value : (num(host.getParam(name)) ?? 0);
        }

        // ---------- playing ----------
        // P slot15: may this action play, the running one aside?
        function allowed(action, list = enable) {
            if (!action) return false;
            if (action === 'idle') return true;
            if ((action === 'change_in' || action === 'change_out') && idleIndex !== 0) return false;
            for (const z of zones) {
                if (!z.extend) continue;
                const range = z.trigger.num;
                if (!Array.isArray(range)) continue;
                const v = paramValue(z.trigger.parameter);
                if (!(range[0] < v && v <= range[1])) continue;
                if (has(z.data.ignore, action)) return false;
                if (has(z.data.enable, action)) return true;
            }
            if (list.length && !list.includes(action)) return false;
            return !ignore.includes(action);
        }

        // P slot16
        function playAction(action, focus) {
            if (!allowed(action)) return false;
            if (playing && !focus) return false;
            if (!host.play(action)) {
                if (!action.startsWith('main_') || !host.play('main_3')) return false;
                action = 'main_3';
            }
            actionName = action;
            setPlaying(action !== 'idle');
            return true;
        }

        function changeIdle(index) {
            if (idleIndex !== index) host.setIdle(index);
            idleIndex = index;
            emit('idle', { idle: index });
            broadcast();
        }

        // P applyActiveData. `idle` overrides the zone's own (listener bands).
        function applyActive(z, idleOverride) {
            const d = z.data;
            const idle = idleOverride ?? d.idle;
            const pickByIdle = (list) => (Array.isArray(list) ? list.filter(e => e[0] === idle) : []);
            if (Array.isArray(d.enable)) enable = d.enable;
            else for (const e of pickByIdle(d.idleEnable)) enable = e[1] ?? [];
            if (Array.isArray(d.ignore)) ignore = d.ignore;
            else for (const e of pickByIdle(d.idleIgnore)) ignore = e[1] ?? [];
            if (Array.isArray(idle)) {
                const choices = idle.filter(i => d.repeatFlag || i !== idleIndex);
                if (choices.length) changeIdle(pick(choices));
            } else if (num(idle) !== null && idle >= 0) {
                changeIdle(idle);
            }
        }

        // ---------- listeners (D onListenerEvent) ----------
        // kind: 'play' (ON_ACTION_PLAY), 'click', 'idle'
        const LISTEN = { play: 1, click: 2, idle: 3 };

        function emit(kind, info) {
            for (const z of zones) {
                if (kind === 'click' && has(z.trigger.clickCd, info.part)) z.cooldown = z.limit;
                if (kind === 'play') z.cooldown = Math.min(z.limit, 0.2);
                const l = z.data.listener;
                if (!l || l.type !== LISTEN[kind]) continue;
                const key = kind === 'play' ? info.action : kind === 'click' ? info.part : info.idle;
                let changed = false;
                for (const c of l.change ?? []) {
                    if (!has(c.keys, key)) continue;
                    let v = c.mode === 1 ? z.target + c.value : c.mode === 2 ? c.value : null;
                    if (v !== null) {
                        changed = true;
                        v = fix(v, z.range, z.rangeAbs, z.direction);
                        if (z.trigger.changeFocus === false) z.prepare = v;
                        else setTarget(z, v);
                    }
                    const index = c.index ?? 1;
                    if (index > 0) {
                        changed = true;
                        z.listIndex = index;
                    }
                }
                if (l.apply?.type === 1 && changed) {
                    const v = z.prepare ?? z.target;
                    let next = null;
                    for (const [lo, hi, idle] of l.apply.bands ?? []) if (lo <= v && v < hi) next = idle;
                    if (next !== null && next !== idleIndex) applyActive(z, next);
                }
            }
        }

        // ---------- a zone triggers (D onEventCallback + P slot19) ----------
        function fire(z) {
            const t = z.trigger;
            let action;
            let focus = Boolean(t.focus);
            let target = t.target;
            let targetFocus = Boolean(t.targetFocus);
            if (t.action !== undefined && t.action !== null) {
                action = pick(t.action);
                if (t.circle && target === z.target) target = z.start;
                z.cooldown = z.limit;
                z.triggered = true;
                if (z.type !== 14) stop(z);
            } else if (Array.isArray(t.actionList)) {
                const step = t.actionList[z.listIndex - 1] ?? {};
                action = pick(step.action);
                if (!step.focus && t.focus) focus = Boolean(t.focus);
                target = step.target;
                targetFocus = Boolean(step.targetFocus);
                if (action) {
                    z.cooldown = z.limit;
                    z.triggered = true;
                }
                if (z.listIndex >= t.actionList.length) {
                    z.listIndex = 1;
                    stop(z);
                } else {
                    z.listIndex++;
                }
            } else {
                if (t.circle && target === z.target) target = z.start;
                z.cooldown = z.limit;
                z.triggered = false;
                stop(z);
            }

            const idle = z.data.idle;
            const same = Array.isArray(idle) ? idle.length === 1 && idle[0] === idleIndex : idle === idleIndex;
            if (idle !== undefined && idle !== null && same && !z.data.repeatFlag) return false;

            if (num(target) !== null) {
                setTarget(z, target);
                if (targetFocus) z.value = z.out = target;
                if (!action) z.revertReset = true;
            }
            if (focus) z.triggered = false;

            const empty = !action;
            if (z.data.idleFocus && empty) {
                action = 'idle';
                changeIdle(num(idle) ?? 0);
            }
            if (playAction(action, focus)) {
                emit('play', { action });
                applyActive(z);
            } else if (empty) {
                applyActive(z);
            }
            if (z.data.idleFocus || action === 'idle') setPlaying(false);
            return true;
        }

        // Types 2, 9 and 11 also tell the listeners that the zone was clicked.
        function fireAndNotify(z) {
            if (fire(z)) emit('click', { part: z.part });
        }

        // ---------- parameters ----------
        function setTarget(z, v) {
            if (v !== z.target) z.stamp = ++writes;
            z.elapsed = 0;
            z.from = z.target;
            z.target = v;
        }

        // ---------- pointer (D startDrag / stopDrag) ----------
        function start(z) {
            if (z.data.ignoreAction && playing) return;
            if (z.active) return;
            z.active = true;
            z.downX = pointer.x;
            z.downY = pointer.y;
            z.downAt = clock;
            z.heldFor = 0;
            if (z.type === 3) z.listIndex = 1;
            z.smoothTime = z.smooth;
        }

        function stop(z) {
            if (!z.active) return;
            z.active = false;
            if (z.revert > 0) {
                z.toStart = z.revert / 1000;
                z.smoothTime = z.revertSmooth;
            }
            z.offTargetX = fix(z.offX, z.range, z.rangeAbs, z.direction);
            z.offTargetY = fix(z.offY, z.range, z.rangeAbs, z.direction);
            if (z.type === 3 && z.trigger.last) z.cooldown = 0;
            z.upX = pointer.x;
            z.upY = pointer.y;
            z.upAt = clock;
            snap(z);
        }

        // D updatePartsParameter: a released drag snaps to the nearest step
        function snap(z) {
            const steps = z.data.snap;
            if (!Array.isArray(steps) || !(z.offsetX || z.offsetY || z.type === 8)) return;
            const mode = z.data.snapMode ?? 1;
            let best = null;
            for (const s of steps) {
                if (mode === 2 && !(s <= z.target)) continue;
                if (mode === 3 && !(z.target <= s)) continue;
                if (best === null || Math.abs(z.target - s) < Math.abs(z.target - best)) best = s;
            }
            if (best === null) return;
            z.offTargetX = z.offTargetY = best;
            setTarget(z, best);
        }

        // D checkClickAction. The game waits 0.1 s after the release; not here.
        function clicked(z) {
            const focus = Boolean(z.trigger.focus);
            if (z.firstDown) {
                if (z.trigger.down) return focus || !playing;
                setAble(z, true);
            } else if (z.firstUp) {
                const short = Math.abs(z.upX - z.downX) < CLICK_MOVE_PX && Math.abs(z.upY - z.downY) < CLICK_MOVE_PX
                    && z.upAt - z.downAt < CLICK_MAX_HOLD_S;
                setAble(z, false);
                if (z.trigger.down || !short) return false;
                if (focus && playing) return actionName === z.trigger.action;
                return !playing;
            }
            return false;
        }

        // ---------- per frame (D updateTrigger) ----------
        function updateTrigger(z, dt, motion) {
            const t = z.trigger;
            if (z.type === null) return;
            if (z.cooldown > 1e-9 && z.cooldown >= dt) {
                z.cooldown -= dt;
                return;
            }
            z.cooldown = 0; // a remainder shorter than a frame must not block a press (dt 0)
            if (z.triggered) return;
            const stepData = Array.isArray(t.actionList) && z.listIndex > 0 ? t.actionList[z.listIndex - 1] : null;
            const time = num(t.time) ?? num(stepData?.time);
            const want = t.num ?? stepData?.num;
            switch (z.type) {
                case 1:
                    if (z.active && num(want) !== null && Math.abs(z.value - want) < Math.abs(want) * 0.25) {
                        z.heldFor += dt;
                        if (time < z.heldFor && !playing) fire(z);
                    }
                    break;
                case 2:
                    if (clicked(z)) fireAndNotify(z);
                    break;
                case 3:
                    if (z.active) {
                        setAble(z, true);
                        if (time !== null && time <= clock - z.downAt && !playing) {
                            setAble(z, false);
                            fire(z);
                            if (z.listIndex !== 1) z.triggered = false;
                            setAble(z, true);
                            z.downAt = clock;
                        }
                    } else if (t.last && z.listIndex !== 1) {
                        z.listIndex = t.actionList.length;
                        setAble(z, false);
                        fire(z);
                        z.cooldown = 0;
                        z.triggered = false;
                    } else {
                        setAble(z, false);
                    }
                    break;
                case 4:
                    if (z.active && Array.isArray(want)) {
                        const x = fix(z.offX, z.range, z.rangeAbs, z.direction);
                        const y = fix(z.offY, z.range, z.rangeAbs, z.direction);
                        if (Math.abs(x - want[0]) <= Math.abs(want[0]) * 0.25
                            && Math.abs(y - want[1]) <= Math.abs(want[1]) * 0.25) {
                            z.heldFor += dt;
                            if (time < z.heldFor && !playing) fire(z);
                        }
                    }
                    break;
                case 5:
                    for (const f of t.constFit ?? []) {
                        if (idleIndex === f.idle && !playing) setTarget(z, f.target);
                    }
                    break;
                case 6:
                    if (clicked(z)) fire(z);
                    break;
                case 8:
                    setAble(z, z.active);
                    if (z.active) {
                        setTarget(z, fix(z.target + dt / t.delta, z.range, z.rangeAbs, z.direction));
                    }
                    break;
                case 9:
                    if (clicked(z) && Math.abs(want - paramValue(t.parameter)) <= 0.05) fireAndNotify(z);
                    break;
                case 10: {
                    let name = t.triggerName;
                    if (name === 'idle' && t.triggerIndex > 0) name += t.triggerIndex;
                    if (motion && motion.group === name && idleIndex === t.triggerIndex) {
                        const r = t.parameterRange;
                        const v = r ? paramValue(r[0]) : null;
                        const inRange = !r || (r[1][0] <= v && v < r[1][1]);
                        if (inRange && t.triggerRate <= motion.normalized && !z.animApplied) {
                            fire(z);
                            z.triggered = false;
                            z.animApplied = true;
                        }
                    } else {
                        z.animApplied = false;
                    }
                    break;
                }
                case 11:
                    if (clicked(z) && Array.isArray(want)) {
                        const v = paramValue(t.parameter || z.param);
                        if (want[0] <= v && v < want[1]) fireAndNotify(z);
                    }
                    break;
                case 12:
                    z.extend = true;
                    break;
                case 13: {
                    if (playing) break;
                    const goal = num(want);
                    if (goal !== null && Math.abs(z.value - goal) <= Math.abs(goal) * 0.1 && !z.moved) {
                        z.moved = true;
                        fire(z);
                        break;
                    }
                    if (z.moved) {
                        z.moved = false;
                        z.value = z.out = z.start;
                        setTarget(z, z.start);
                    }
                    if (--z.moveStep > 0) break;
                    z.moveStep = 10;
                    z.moveLast = z.moveNow;
                    z.moveNow = paramValue(t.parameter);
                    if (z.moveLast !== null && z.moveNow !== z.moveLast) {
                        const delta = Math.abs(z.moveNow - z.moveLast) * (t.rate || 0);
                        setTarget(z, fix(z.target + delta, z.range, z.rangeAbs, z.direction));
                    }
                    break;
                }
                case 15:
                    if (clicked(z)) playBoard(z);
                    break;
                case 16:
                    if (result !== null && (t.win === 1 || t.win === true) === result) {
                        result = null;
                        fire(z);
                        z.triggered = false;
                    }
                    break;
            }
        }

        // live2dextend: the one tic-tac-toe skin. 1 player, -1 the game.
        function playBoard(z) {
            const cells = zones.filter(c => c.type === 15);
            if (z.target !== 0) return;
            setTarget(z, 1);
            const owner = (mark) => new Set(cells.filter(c => Math.sign(c.target) === mark).map(c => c.trigger.index));
            const finished = () => {
                const player = owner(1);
                const ai = owner(-1);
                for (const line of LINES) {
                    if (line.every(i => player.has(i))) return (result = true), true;
                    if (line.every(i => ai.has(i))) return (result = false), true;
                }
                return player.size + ai.size >= 9 ? ((result = true), true) : false;
            };
            if (finished()) return;
            const free = cells.filter(c => c.target === 0);
            if (free.length) {
                const c = pick(free);
                setTarget(c, -1);
                c.delay = 0.2;
                finished();
            }
        }

        // D updateParameterUpdateFlag: whether this frame may move the written value
        function updateFlag(z) {
            if (z.type === 5) {
                z.comOff = playing && has(z.trigger.removeComList, actionName);
                z.updating = !z.comOff;
            } else {
                z.updating = LIVE_TYPES.has(z.type);
            }
        }

        function updateDrag(z) {
            if (!z.offsetX && !z.offsetY) return;
            if (z.active) {
                let v = null;
                if (z.offsetX) v = z.offX = z.offTargetX + (pointer.x - z.downX) / z.offsetX;
                if (z.offsetY) v = z.offY = z.offTargetY + (pointer.y - z.downY) / z.offsetY;
                setTarget(z, fix(v, z.range, z.rangeAbs, z.direction));
            }
            z.updating = true;
        }

        function updateReact(z, reactPos) {
            const { reactX, reactY } = z.data;
            if (!reactX && !reactY) return;
            if (reactPos) {
                setTarget(z, fix(reactX ? reactPos.x * reactX : reactPos.y * reactY, z.range, z.rangeAbs, z.direction));
            }
            z.updating = true;
        }

        // D updateParameterValue + live2dextend CustomSmoothValue (linear)
        function updateValue(z, dt) {
            if (z.delay > 0) {
                z.delay -= dt;
                return;
            }
            if (z.prepare !== null && !playing) {
                setTarget(z, z.prepare);
                z.prepare = null;
            }
            if (z.updating && z.value !== z.target) {
                if (Math.abs(z.value - z.target) < 0.05 || !(z.smoothTime > 0)) {
                    z.value = z.target;
                } else {
                    z.elapsed = Math.min(Math.max(z.elapsed + dt, 0), z.smoothTime);
                    z.value = z.from + (z.target - z.from) * z.elapsed / z.smoothTime;
                }
            }
            if (z.updating) z.out = z.value;
        }

        // D updateRelationValue
        function updateRelations(z, dt) {
            for (const rel of z.relations) {
                const r = rel.data;
                let v = null;
                let on = false;
                if (r.type === 101) [v, on] = [z.offX, true];
                else if (r.type === 102) [v, on] = [z.offY, true];
                else if (r.type === 103) [v, on] = [r.values?.[z.listIndex - 1] ?? 0, true];
                else if (r.type === 104) {
                    if (!playing) z.idleArmed = false;
                    else if (actionName === z.trigger.action) z.idleArmed = true;
                    if (!playing) z.idleSince = null;
                    if (z.idleArmed && idleIndex === r.idle) {
                        if (z.idleSince === null) z.idleSince = clock;
                        on = clock - z.idleSince >= (r.time ?? 0);
                    }
                    v = z.target;
                }
                if (v === null) v = z.target;
                const goal = num(r.target) ?? fix(v, r.range ?? z.range, r.rangeAbs === undefined ? z.rangeAbs : Boolean(r.rangeAbs),
                    r.dragDirect ?? z.direction);
                const smooth = num(r.smooth) ?? z.smooth;
                const k = smooth > 0 ? Math.min(1, dt / smooth) : 1;
                rel.value += (goal - rel.value) * k;
                if (Math.abs(goal - rel.value) <= 0.01) rel.value = goal;
                rel.enable = on;
            }
        }

        function checkReset(z, dt) {
            if (z.active || z.toStart === null) return;
            z.toStart -= dt;
            if (z.toStart > 0) return;
            setTarget(z, z.start);
            z.toStart = null;
            if (z.revertReset) {
                z.triggered = false;
                z.revertReset = false;
            }
            z.offX = z.offY = z.offTargetX = z.offTargetY = z.start;
        }

        // `which` limits a pointer event to the zones it concerns (and dt 0).
        function run(which, dt, motion, reactPos) {
            for (const z of which) {
                z.firstDown = !z.wasActive && z.active;
                z.firstUp = z.wasActive && !z.active;
                z.wasActive = z.active;
                // a release ends the hold even when a cooldown skips the trigger
                if (z.firstUp) setAble(z, false);
                updateTrigger(z, dt, motion);
                updateFlag(z);
                updateDrag(z);
                updateReact(z, reactPos);
                updateValue(z, dt);
                updateRelations(z, dt);
                checkReset(z, dt);
            }
        }

        // ---------- what a hint may promise ----------
        const has_ = (action) => !host.has || host.has(action)
            || (action.startsWith('main_') && host.has('main_3'));
        // a press holds every action off; a hint is about the model at rest
        const playable = (action) => Boolean(action) && allowed(action, able ? enableBeforeHold : enable) && has_(action);

        // A click zone may carry a drag as well: the click is the promise while
        // it can fire, the drag otherwise (it moves the parameter either way).
        function hint(z) {
            if (!z.part) return null;
            if (z.data.ignoreAction && playing) return null;
            const t = z.trigger;
            const drags = Boolean((z.offsetX || z.offsetY) && (z.param || z.type !== null));
            const acts = (CLICK_TYPES.has(z.type) || HOLD_TYPES.has(z.type)) && Boolean(t.action || t.actionList);
            if (drags && !(acts && useHint(z) !== null)) return 'drag';
            return z.type === null ? null : useHint(z);
        }

        // what a click or a hold would do now
        function useHint(z) {
            const t = z.trigger;
            const idle = z.data.idle;
            const samePose = !z.data.repeatFlag
                && (Array.isArray(idle) ? idle.length === 1 && idle[0] === idleIndex : idle === idleIndex);
            if (HOLD_TYPES.has(z.type)) {
                if (samePose) return null;
                const steps = z.type === 3 ? (t.actionList ?? []) : null;
                if (steps) return !playing && steps.some(s => [].concat(s.action).some(playable)) ? 'hold' : null;
                return 'hold';
            }
            if (!CLICK_TYPES.has(z.type)) return null;
            if (z.type === 15) return z.target === 0 ? 'click' : null;
            const focus = Boolean(t.focus);
            // checkClickAction: a focus zone cuts only the action it names
            if (playing && (!focus || (!t.down && actionName !== t.action))) return null;
            if (z.type === 9 && !(Math.abs(t.num - paramValue(t.parameter)) <= 0.05)) return null;
            if (z.type === 11) {
                const v = paramValue(t.parameter || z.param);
                if (!Array.isArray(t.num) || !(t.num[0] <= v && v < t.num[1])) return null;
            }
            const step = Array.isArray(t.actionList) ? t.actionList[z.listIndex - 1] : null;
            const action = step ? step.action : t.action;
            if (samePose) return null;
            if ([].concat(action ?? []).some(playable)) return 'click';
            // no action of its own that may play: anything else it changes?
            const target = step ? step.target : t.target;
            if (z.param && num(target) !== null && target !== z.target) return 'click';
            if (z.relations.some(r => r.data.type === 103)) return 'click';
            if (z.type !== 6 && zones.some(o => o.data.listener?.type === LISTEN.click
                && (o.data.listener.change ?? []).some(c => has(c.keys, z.part)
                    && (c.mode === 2 ? fix(c.value, o.range, o.rangeAbs, o.direction) !== o.target
                        : fix(o.target + c.value, o.range, o.rangeAbs, o.direction) !== o.target)))) return 'click';
            if (!action && (num(idle) !== null || Array.isArray(idle))) return 'click';
            return null;
        }

        return {
            zones,
            hint,
            press(part, x, y) {
                pointer.x = x;
                pointer.y = y;
                held = zones.filter(z => z.part === part);
                for (const z of held) start(z);
                run(held, 0);
            },
            move(x, y) {
                pointer.x = x;
                pointer.y = y;
            },
            release(x, y) {
                pointer.x = x;
                pointer.y = y;
                const released = held;
                held = [];
                for (const z of released) stop(z);
                run(released, 0);
            },
            cancel() {
                for (const z of held) {
                    stop(z);
                    z.wasActive = false; // no release will follow: not a click
                    setAble(z, false);
                }
                held = [];
            },
            step(dtMs, { motion = null, reactPos = null } = {}) {
                const dt = dtMs / 1000;
                clock += dt;
                if (!playing) for (const z of zones) z.triggered = false;
                run(zones, dt, motion, reactPos);
            },
            finish() {
                if (playing) setPlaying(false);
            },
            // head, body, special and the menus: P TriggerAction
            play: (action) => playAction(action, false),
            allowed: (action) => playable(action) && !playing,
            // the model does not follow the pointer (react_condition, ignore_react)
            ignoresGaze: () => zones.some(z => {
                if (z.active && z.data.ignoreReact) return true;
                const { idleOn, idleOff } = z.data.reactCondition || {};
                if (idleOff?.length) return idleOff.includes(idleIndex);
                return Boolean(idleOn?.length) && !idleOn.includes(idleIndex);
            }),
            // the viewer's own menus play anything, as the game's skin viewer does
            force(action) {
                if (!host.play(action)) return false;
                actionName = action;
                setPlaying(action !== 'idle');
                return true;
            },
            setIdle: (index) => changeIdle(index),
            snapshot() {
                return structuredClone({
                    s: [clock, idleIndex, playing, actionName, enable, ignore, able, enableBeforeHold, writes, result, pointer.x, pointer.y],
                    z: zones.map(({ data, trigger, relations, ...rest }) => rest),
                    r: zones.map(z => z.relations.map(({ data, ...rest }) => rest)),
                });
            },
            restore(saved) {
                const c = structuredClone(saved);
                [clock, idleIndex, playing, actionName, enable, ignore, able, enableBeforeHold, writes, result, pointer.x, pointer.y] = c.s;
                held = [];
                zones.forEach((z, i) => {
                    Object.assign(z, c.z[i]);
                    z.relations.forEach((rel, j) => Object.assign(rel, c.r[i][j]));
                });
            },
            values() {
                const out = [];
                const owner = owners();
                for (const z of zones) {
                    if (owner.get(z.param) === z) out.push({ name: z.param, value: z.out, mode: z.mode });
                    for (const rel of z.relations) {
                        if (rel.enable) out.push({ name: rel.data.name, value: rel.value, mode: rel.data.mode ?? z.mode });
                    }
                }
                return out;
            },
            state: () => ({ idleIndex, playing, action: actionName, enable: [...enable], ignore: [...ignore] }),
            reset() {
                clock = 0;
                playing = false;
                actionName = null;
                enable = [];
                ignore = [];
                able = false;
                held = [];
                result = null;
                for (const z of zones) {
                    clearDrag(z);
                    for (const rel of z.relations) Object.assign(rel, { value: num(rel.data.start) ?? z.start, enable: false });
                }
                if (idleIndex !== 0) host.setIdle(0);
                idleIndex = 0;
            },
        };
    }

    root.MizuEngine = root.MizuEngine || {};
    root.MizuEngine.createGame = createGame;
})(typeof window !== 'undefined' ? window : globalThis);
