#!/usr/bin/env node
// Drive every skin's drags[] through the game engine, without a renderer:
// from the first pose, use every hinted zone, follow every new state, and report
//   dead    a hint was shown and using the zone changed nothing
//   stuck   a pose with no hinted zone left (only ↺ gets out)
//   unused  an action the skin declares that was never played
// usage: scripts/sweep-interactions.mjs [prefab...]   (one JSON line per skin, then totals)
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(REPO, 'web', 'assets');
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(join(REPO, 'web/engine/game.js'), 'utf8'));
const { createGame } = globalThis.MizuEngine;

const MAX_STATES = 300;
const BUDGET_MS = Number(process.env.SWEEP_BUDGET_MS) || 6000; // per skin; drag-heavy skins have no small state space
const FAR = 3000; // px: past the end of any drag

const read = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };

function load(prefab) {
    const dir = join(ASSETS, prefab);
    const drags = read(join(dir, 'skins.json'))?.drags ?? [];
    const model = read(join(dir, `${prefab}.model3.json`));
    const motions = new Set(Object.keys(model?.FileReferences?.Motions ?? {}).map(m => m.toLowerCase()));
    return { drags, motions };
}

// A seeded generator, so that replaying a path gives the same random picks.
function seed() {
    let s = 1;
    Math.random = () => (s = (s * 48271) % 2147483647) / 2147483647;
}

function session({ drags, motions }) {
    seed();
    const log = [];
    const game = createGame({
        drags,
        host: {
            has: (a) => a === 'idle' || motions.has(a.toLowerCase()),
            play: (a) => { if (!motions.has(a.toLowerCase())) return false; log.push(a.toLowerCase()); return true; },
            setIdle: (n) => log.push(`idle=${n}`),
            getParam: () => 0,
        },
    });
    const step = (ms) => {
        for (let t = 0; t < ms; t += 50) {
            const s = game.state();
            const group = s.playing ? s.action : `idle${s.idleIndex || ''}`;
            game.step(50, { motion: { group, normalized: 1 } });
        }
    };
    const settle = () => {
        for (let i = 0; i < 4; i++) { // an animationPlay chain can follow
            step(400);
            game.finish();
        }
        step(1200);
    };
    return { game, log, step, settle };
}

// Use one zone; true when that did anything, before or after letting go.
function apply(s, [index, kind, direction]) {
    const zone = s.game.zones[index];
    const before = full(s.game);
    const played = s.log.length;
    const far = kind === 'drag' ? FAR * direction : 0;
    let held = false;
    s.game.press(zone.part, 0, 0);
    if (kind === 'drag') {
        s.game.move(far, far);
        for (let t = 0; t < 2500; t += 50) { // a drag may fire and spring back at once
            s.step(50);
            held ||= full(s.game) !== before;
        }
    } else if (kind === 'hold') {
        for (let t = 0; t < 9000; t += 1500) { // motions end while the pointer stays down
            s.step(1500);
            s.game.finish();
        }
    } else {
        s.step(100);
    }
    s.game.release(far, far);
    const released = s.log.length > played;
    s.settle();
    return held || released || s.log.length > played || full(s.game) !== before;
}

const full = (game) => JSON.stringify([game.state(), game.values().map(v => [v.name, Math.round(v.value * 10)]),
    game.zones.map(z => z.listIndex)]);

// What the rules read: two states that agree on this behave the same.
function readNames(drags) {
    const names = new Set();
    for (const d of drags) {
        const t = d.trigger ?? {};
        if (t.parameter) names.add(t.parameter);
        if ([9, 11, 12, 13, 15, 16].includes(t.type) || d.listener?.apply || t.target !== undefined) names.add(d.param);
    }
    return names;
}

const key = (game, names) => JSON.stringify([game.state(), game.zones.map(z => z.listIndex),
    game.values().filter(v => names.has(v.name)).map(v => [v.name, Math.round(v.value)])]);

export function sweep(prefab) {
    const skin = load(prefab);
    const declared = new Set();
    for (const d of skin.drags) {
        for (const a of [d.trigger?.action, ...(d.trigger?.actionList ?? []).map(x => x.action)].flat()) {
            if (a) declared.add(String(a).toLowerCase());
        }
    }
    const report = { prefab, states: 0, complete: true, dead: new Set(), stuck: new Set(), refusedMidAction: new Set(), played: new Set() };
    const names = readNames(skin.drags);
    const s = session(skin);
    s.settle();
    const seen = new Set([key(s.game, names)]);
    const queue = [s.game.snapshot()];
    const began = Date.now();
    while (queue.length) {
        if (report.states >= MAX_STATES || Date.now() - began > BUDGET_MS) { report.complete = false; break; }
        const here = queue.shift();
        report.states++;
        s.game.restore(here);
        const ops = [];
        s.game.zones.forEach((zone, i) => {
            const kind = s.game.hint(zone);
            if (kind === 'drag') ops.push([i, kind, 1], [i, kind, -1]);
            else if (kind) ops.push([i, kind, 0]);
            if (kind === 'hold' && (zone.offsetX || zone.offsetY)) ops.push([i, 'drag', 1], [i, 'drag', -1]);
            if (kind === 'drag' && zone.type === 3) ops.push([i, 'hold', 0]);
            if (kind === 'click' && (zone.offsetX || zone.offsetY)) ops.push([i, 'drag', 1], [i, 'drag', -1]);
        });
        const idle = s.game.state().idleIndex;
        if (!ops.length && idle !== 0) report.stuck.add(idle);
        const changed = new Map();
        for (const op of ops) {
            s.game.restore(here);
            s.log.length = 0;
            // a hint given while an action still plays has to hold as well
            if (op[1] === 'click') {
                const zone = s.game.zones[op[0]];
                s.game.press(zone.part, 0, 0);
                s.step(100);
                s.game.release(0, 0);
                s.step(400);
                if (s.game.state().playing) {
                    s.game.zones.forEach(z => {
                        if (s.game.hint(z) !== 'click') return;
                        const mid = s.game.snapshot();
                        const before = full(s.game);
                        const played = s.log.length;
                        s.game.press(z.part, 0, 0);
                        s.step(100);
                        s.game.release(0, 0);
                        if (s.log.length === played && full(s.game) === before) report.refusedMidAction.add(`${z.data.id}:${z.part}`);
                        s.game.restore(mid);
                    });
                }
                s.game.restore(here);
                s.log.length = 0;
            }
            const effect = apply(s, op);
            changed.set(op[0], (changed.get(op[0]) ?? false) || effect);
            for (const a of s.log) report.played.add(a);
            const k = key(s.game, names);
            if (!seen.has(k)) {
                seen.add(k);
                queue.push(s.game.snapshot());
            }
        }
        s.game.restore(here);
        for (const [i, effect] of changed) {
            const zone = s.game.zones[i];
            if (!effect) report.dead.add(`${zone.data.id}:${zone.part}:type${zone.type}:idle${idle}`);
        }
    }
    report.unused = [...declared].filter(a => skin.motions.has(a) && !report.played.has(a));
    report.declared = declared.size;
    return { ...report, dead: [...report.dead], stuck: [...report.stuck], refusedMidAction: [...report.refusedMidAction], played: report.played.size };
}

const args = process.argv.slice(2);
const names = args.filter(a => !a.startsWith('--'));
const prefabs = names.length ? names
    : readdirSync(ASSETS).filter(p => read(join(ASSETS, p, 'skins.json'))?.drags?.length).sort();
const reports = [];
for (const prefab of prefabs) {
    let r;
    try { r = sweep(prefab); } catch (e) { r = { prefab, error: String(e.stack ?? e), states: 0, complete: false, dead: [], stuck: [], refusedMidAction: [], unused: [], declared: 0 }; }
    reports.push(r);
    console.log(JSON.stringify(r));
}
const sum = (k) => reports.reduce((n, r) => n + (Array.isArray(r[k]) ? r[k].length : r[k]), 0);
const count = (k) => reports.filter(r => r[k].length).length;
console.log(`skins ${reports.length}  errors ${reports.filter(r => r.error).length}  searched completely ${reports.filter(r => r.complete).length}`);
console.log(`declared actions ${sum('declared')}  never played ${sum('unused')}`);
console.log(`dead hints: ${count('dead')} skins, ${sum('dead')} zone/pose pairs`);
console.log(`mid-action dead hints: ${count('refusedMidAction')} skins, ${sum('refusedMidAction')}`);
console.log(`stuck poses: ${count('stuck')} skins, ${sum('stuck')}`);
