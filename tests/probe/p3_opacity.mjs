// Part-opacity probe: a motion's PartOpacity curves reach the model, and the
// parts it changed go back to their defaults once another motion takes over.
// The model and the motion are found by scanning the local library for a curve that
// leaves 1. Run: node tests/probe/p3_opacity.mjs [prefab group]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { withPage } from './_env.mjs';

const LIBRARY = join(homedir(), '.local/share/mizu/l2d');
const TOLERANCE = 0.05;

// value of a motion3.json curve at time t (linear, stepped and bezier segments)
function curveAt(seg, t) {
    let t0 = seg[0], v0 = seg[1], i = 2;
    while (i < seg.length) {
        const type = seg[i];
        const end = type === 1 ? i + 5 : i + 1;
        const t1 = seg[end], v1 = seg[end + 1];
        if (t < t1) {
            if (type === 2) return v0;
            if (type === 3) return v1;
            const k = (t - t0) / (t1 - t0);
            if (type === 0) return v0 + (v1 - v0) * k;
            const [a, b] = [seg[i + 2], seg[i + 4]];
            return (1 - k) ** 3 * v0 + 3 * k * (1 - k) ** 2 * a + 3 * k * k * (1 - k) * b + k ** 3 * v1;
        }
        t0 = t1; v0 = v1; i = end + 2;
    }
    return v0;
}

const partCurves = (file) => JSON.parse(readFileSync(file, 'utf8')).Curves
    .filter(c => c.Target === 'PartOpacity');

function findCase(onlyPrefab, onlyGroup) {
    for (const prefab of onlyPrefab ? [onlyPrefab] : readdirSync(LIBRARY).sort()) {
        const settings = join(LIBRARY, prefab, `${prefab}.model3.json`);
        if (!existsSync(settings)) continue;
        const motions = JSON.parse(readFileSync(settings, 'utf8')).FileReferences.Motions ?? {};
        const idleKey = Object.keys(motions).find(g => g.toLowerCase() === 'idle');
        if (!idleKey) continue;
        const idleParts = new Set(partCurves(join(LIBRARY, prefab, motions[idleKey][0].File)).map(c => c.Id));
        for (const [group, list] of Object.entries(motions)) {
            if (/^(idle\d*|effect)$/i.test(group) || (onlyGroup && group !== onlyGroup)) continue;
            const file = join(LIBRARY, prefab, list[0].File);
            const duration = JSON.parse(readFileSync(file, 'utf8')).Meta.Duration;
            const middle = duration / 2;
            const curve = partCurves(file).find(c => !idleParts.has(c.Id)
                && [middle - 0.4, middle, middle + 0.4].every(t => curveAt(c.Segments, t) < 0.9));
            if (curve && duration > 2 && duration < 12) {
                return { prefab, group, duration, part: curve.Id, segments: curve.Segments };
            }
        }
    }
    throw new Error('no local motion with a part-opacity curve below 1 in its middle');
}

const found = findCase(process.argv[2], process.argv[3]);
console.log(`case: ${found.prefab} ${found.group} part ${found.part} (${found.duration} s)`);

const report = await withPage(found.prefab, async (page) => {
    const read = `(() => { const p = __mizu.model.internalModel.coreModel._model.parts;
        return p.opacities[p.ids.indexOf(${JSON.stringify(found.part)})]; })()`;
    const playing = `__mizu.model.internalModel.motionManager.state.currentGroup === ${JSON.stringify(found.group)}`;
    await page.waitFor('!!__mizu.engine', 20000);
    const rest = await page.evaluate(read);
    await page.evaluate(`window.mizu.motion(${JSON.stringify(found.group)})`);
    await page.waitFor(playing, 10000, 50);
    // the queue entry's own clock says where in the curve the model is
    const mid = await page.evaluate(`(async () => {
        const im = __mizu.model.internalModel, q = im.motionManager.queueManager;
        for (;;) {
            const e = q._motions[0];
            const at = e && e._startTimeSeconds > 0 ? e._lastEventCheckSeconds - e._startTimeSeconds : 0;
            if (at >= ${found.duration / 2}) return { at, value: ${read} };
            await new Promise(r => requestAnimationFrame(r));
        }
    })()`);
    await page.waitFor(`!(${playing})`, (found.duration + 6) * 1000);
    await new Promise(r => setTimeout(r, 1500));
    return { rest, mid, after: await page.evaluate(read) };
});

const want = curveAt(found.segments, report.mid.at);
let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
check(Math.abs(report.mid.value - want) <= TOLERANCE,
    `opacity ${report.mid.value.toFixed(3)} follows the curve (${want.toFixed(3)}) at ${report.mid.at.toFixed(2)} s`);
check(Math.abs(report.after - report.rest) <= TOLERANCE,
    `opacity returns to its default ${report.rest.toFixed(3)} afterwards (got ${report.after.toFixed(3)})`);
process.exit(pass ? 0 : 1);
