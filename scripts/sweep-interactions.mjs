#!/usr/bin/env node
// Drive every skin's drags[] through the game engine, without a renderer:
// from the first pose, use every hinted zone, follow every new state, and report
//   dead    a hint was shown and using the zone changed nothing
//   stuck   a pose with no hinted zone left (only ↺ gets out)
//   unused  an action the skin declares that was never played
// usage: scripts/sweep-interactions.mjs [prefab...] [--json] [--verbose]
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(REPO, 'web', 'assets');
globalThis.window = globalThis;
vm.runInThisContext(readFileSync(join(REPO, 'web/engine/game.js'), 'utf8'));
const { createGame } = globalThis.MizuEngine;

const MAX_STATES = 250;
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

function apply(s, [index, kind, direction]) {
    const zone = s.game.zones[index];
    s.game.press(zone.part, 0, 0);
    if (kind === 'drag') {
        s.game.move(FAR * direction, FAR * direction);
        s.step(2500);
    } else if (kind === 'hold') {
        s.step(9000);
    } else {
        s.step(100);
    }
    s.game.release(kind === 'drag' ? FAR * direction : 0, kind === 'drag' ? FAR * direction : 0);
    s.settle();
}

const signature = (game) => JSON.stringify([game.state(), game.values().map(v => [v.name, Math.round(v.value * 10)]),
    game.zones.map(z => z.listIndex)]);

export function sweep(prefab) {
    const skin = load(prefab);
    const declared = new Set();
    for (const d of skin.drags) {
        for (const a of [d.trigger?.action, ...(d.trigger?.actionList ?? []).map(x => x.action)].flat()) {
            if (a) declared.add(String(a).toLowerCase());
        }
    }
    const report = { prefab, states: 0, dead: new Set(), stuck: new Set(), unused: [], played: new Set() };
    const start = session(skin);
    start.settle();
    const seen = new Set([signature(start.game)]);
    const queue = [[]];
    while (queue.length && report.states < MAX_STATES) {
        const path = queue.shift();
        report.states++;
        const replay = () => {
            const s = session(skin);
            s.settle();
            for (const op of path) apply(s, op);
            return s;
        };
        const here = replay();
        const ops = [];
        here.game.zones.forEach((zone, i) => {
            const kind = here.game.hint(zone);
            if (kind === 'drag') ops.push([i, kind, 1], [i, kind, -1]);
            else if (kind) ops.push([i, kind, 0]);
        });
        const idle = here.game.state().idleIndex;
        if (!ops.length && idle !== 0) report.stuck.add(idle);
        const changed = new Map();
        for (const op of ops) {
            const s = replay();
            const before = signature(s.game);
            const played = s.log.length;
            apply(s, op);
            for (const a of s.log) report.played.add(a);
            const after = signature(s.game);
            const effect = s.log.length > played || after !== before;
            changed.set(op[0], (changed.get(op[0]) ?? false) || effect);
            if (!seen.has(after)) {
                seen.add(after);
                queue.push([...path, op]);
            }
        }
        for (const [i, effect] of changed) {
            const zone = here.game.zones[i];
            if (!effect) report.dead.add(`${zone.data.id}:${zone.part}:type${zone.type}:idle${idle}`);
        }
    }
    report.unused = [...declared].filter(a => skin.motions.has(a) && !report.played.has(a));
    report.declared = declared.size;
    return { ...report, dead: [...report.dead], stuck: [...report.stuck], played: report.played.size };
}

const args = process.argv.slice(2);
const names = args.filter(a => !a.startsWith('--'));
const prefabs = names.length ? names
    : readdirSync(ASSETS).filter(p => read(join(ASSETS, p, 'skins.json'))?.drags?.length).sort();
const reports = [];
for (const prefab of prefabs) {
    const r = sweep(prefab);
    reports.push(r);
    if (args.includes('--verbose') || names.length) console.log(JSON.stringify(r));
}
if (args.includes('--json')) {
    console.log(JSON.stringify(reports));
} else {
    const sum = (key) => reports.reduce((n, r) => n + (Array.isArray(r[key]) ? r[key].length : r[key]), 0);
    console.log(`skins ${reports.length}  declared actions ${sum('declared')}  never played ${sum('unused')}`);
    console.log(`skins with dead hints ${reports.filter(r => r.dead.length).length} (${sum('dead')} zone/pose pairs)`);
    console.log(`skins with stuck poses ${reports.filter(r => r.stuck.length).length} (${sum('stuck')} poses)`);
    console.log(`skins cut off at ${MAX_STATES} states ${reports.filter(r => r.states >= MAX_STATES).length}`);
}
