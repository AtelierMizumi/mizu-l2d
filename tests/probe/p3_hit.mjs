// Hit-testing probe: the visible zone drawn on top is the one that is hit, a
// zone hidden in this pose is not, and zones are only computed for a pointer
// that moves, at most once per frame.
// Run: node tests/probe/p3_hit.mjs [prefab=benningdun_2]
import { withPage } from './_env.mjs';

const prefab = process.argv[2] || 'benningdun_2';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };

await withPage(prefab, async (page) => {
    await page.waitFor('!!__mizu.engine', 20000);
    await sleep(500);
    const zones = await page.evaluate(`(() => {
        const im = __mizu.model.internalModel, d = im.coreModel._model.drawables;
        const inside = (h, p) => {
            const m = __mizu.model.toModelPosition(p, new PIXI.Point());
            return MizuEngine.pointInMesh(m.x, m.y, im.getDrawableVertices(h.index), d.indices[h.index]);
        };
        const list = __mizu.hotspots.filter(h => h.index >= 0 && canAnswer(h.zone));
        const inert = __mizu.hotspots.filter(h => h.index >= 0 && !canAnswer(h.zone)).length;
        const shown = h => Live2DCubismCore.Utils.hasIsVisibleBit(d.dynamicFlags[h.index]);
        const out = { inert, hidden: 0, hiddenHit: 0, tested: 0, wrong: [] };
        for (const h of list) {
            if (!shown(h)) out.hidden++;
            const v = im.getDrawableVertices(h.index), idx = d.indices[h.index];
            const c = new PIXI.Point((v[idx[0]*2] + v[idx[1]*2] + v[idx[2]*2]) / 3, (v[idx[0]*2+1] + v[idx[1]*2+1] + v[idx[2]*2+1]) / 3);
            im.localTransform.apply(c, c);
            __mizu.model.toGlobal(c, c);
            const got = findHotspotAtPoint(c);
            if (got && got.index >= 0 && !shown(got)) out.hiddenHit++;
            if (!got || got.index < 0) { if (shown(h) && !got) out.wrong.push(h.part + ' missed'); continue; }
            out.tested++;
            const above = list.filter(o => shown(o) && inside(o, c)).sort((a, b) => d.renderOrders[b.index] - d.renderOrders[a.index])[0];
            if (above && above.index !== got.index) out.wrong.push(h.part + ': ' + got.part + ' instead of ' + above.part);
        }
        return out;
    })()`);
    check(zones.tested > 0 && zones.wrong.length === 0, `the top visible zone is hit at ${zones.tested} zone centres ${zones.wrong.slice(0, 4).join('; ')}`);
    check(zones.hiddenHit === 0, `none of ${zones.hidden} hidden zones is hit (${zones.inert} have nothing to answer with)`);

    await page.evaluate(`(() => {
        const im = __mizu.model.internalModel, orig = im.getDrawableVertices.bind(im);
        window.__reads = { n: 0, frames: 0, perFrame: 0, cur: 0 };
        im.getDrawableVertices = i => { __reads.n++; __reads.cur++; return orig(i); };
        __mizu.app.ticker.add(() => { __reads.frames++; __reads.perFrame = Math.max(__reads.perFrame, __reads.cur); __reads.cur = 0; });
    })()`);
    const move = (x, y) => page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, pointerType: 'mouse' });
    await move(300, 300);
    await sleep(400);
    await page.evaluate('__reads.n = 0; __reads.frames = 0; __reads.perFrame = 0; __reads.cur = 0');
    await sleep(1000);
    const rest = await page.evaluate('({ ...__reads })');
    check(rest.frames > 5 && rest.n === 0, `no zone is computed at rest (${rest.n} mesh reads in ${rest.frames} frames)`);
    for (let i = 0; i < 40; i++) await move(300 + i * 8, 300 + i * 3);
    await sleep(300);
    const moved = await page.evaluate('({ ...__reads, zones: __mizu.hotspots.length })');
    check(moved.n > 0 && moved.perFrame <= moved.zones, `a moving pointer reads each zone at most once per frame (${moved.perFrame} of ${moved.zones})`);
});
console.log(pass ? `\nPASS hit test on ${prefab}` : `\nFAIL hit test on ${prefab}`);
process.exit(pass ? 0 : 1);
