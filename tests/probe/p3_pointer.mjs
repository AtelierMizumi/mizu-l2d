// The host's pointer API (a press on a mirrored monitor arrives through it):
// a press fires at once, a drag moves its parameter, a cancelled press leaves
// nothing held. Run: node tests/probe/p3_pointer.mjs
import { withPage } from './_env.mjs';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
// a point where the wanted kind of zone is hit
const POINT = (wanted) => `(() => { for (const h of __mizu.hotspots.filter(h => h.index >= 0 && (${wanted})(h))) {
    const b = computeHotspotBounds(h); if (!b) continue;
    const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
    __mizu.model.internalModel.localTransform.apply(c, c); __mizu.model.toGlobal(c, c);
    if (findHotspotAtPoint(c) === h && c.x >= 0 && c.y >= 0 && c.x < innerWidth && c.y < innerHeight)
        return { x: c.x, y: c.y, action: h.action, param: h.zone?.param, vertical: Boolean(h.zone?.offsetY && !h.zone?.offsetX) }; }
    return null; })()`;

await withPage('gaoxiong_7', async (page) => {
    await sleep(500);
    const p = await page.evaluate(POINT('h => !h.zone'));
    const fired = await page.evaluate(`(() => { window.mizu.pointer('down', ${p.x}, ${p.y}); return engineLastAction; })()`);
    check(fired === p.action, `down alone fires ${p.action} (${fired})`);
    await page.evaluate(`window.mizu.pointer('up', ${p.x}, ${p.y})`);
});

await withPage('wuqi_3', async (page) => {
    await sleep(1200);
    const p = await page.evaluate(POINT('h => h.zone?.param && (h.zone.offsetX || h.zone.offsetY) && !h.zone.trigger.type'));
    const at = (d) => (p.vertical ? [p.x, p.y + d] : [p.x + d, p.y]).join(', ');
    const value = `__mizu.paramSnapshot?.[${JSON.stringify(p.param)}]`;
    // returns how far the parameter got while the pointer was held
    const drag = async (sign, last) => {
        let far = 0;
        await page.evaluate(`window.mizu.pointer('down', ${at(0)})`);
        for (let d = 10; d <= 160; d += 10) {
            await page.evaluate(`window.mizu.pointer('move', ${at(sign * d)})`);
            await sleep(20);
            far = Math.max(far, Math.abs(await page.evaluate(value) ?? 0));
        }
        await page.evaluate(`window.mizu.pointer('${last}', ${at(sign * 160)})`);
        return far;
    };
    // one way moves it, the other is clamped by the zone's dragDirect
    const moved = Math.max(await drag(-1, 'up'), await drag(1, 'up'));
    check(moved > 0.01, `dragging moves ${p.param} (${moved})`);
    await drag(-1, 'cancel');
    check(await page.evaluate('pressed === null && press === null'), 'a cancelled press holds nothing');
});
console.log(pass ? '\nPASS host pointer API' : '\nFAIL host pointer API');
process.exit(pass ? 0 : 1);
