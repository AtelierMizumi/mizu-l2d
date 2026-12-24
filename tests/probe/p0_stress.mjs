// Messy input, then rest: 100 random clicks, drags and cancels must leave the
// model unlocked, with a usable zone and never two voices. Then the two kinds
// of zone a click probe does not reach: a long press (type 3) and a chain that
// follows the idle motion (type 10).
// Run: node tests/probe/p0_stress.mjs [prefab=gaoxiong_7]
import { withPage } from './_env.mjs';

const prefab = process.argv[2] || 'gaoxiong_7';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
const STATE = '__mizu.engine.state()';
const noErrors = (page) => {
    const errors = page.consoleLogs().filter(l => /^\[(exception|error)\]/.test(l) && !/404|Failed to load resource/.test(l));
    check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
};
const CENTRES = `__mizu.hotspots.filter(h => h.index >= 0 && isMeshShown(h.index)).map(h => {
    const b = computeHotspotBounds(h); if (!b) return null;
    const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
    __mizu.model.internalModel.localTransform.apply(c, c); __mizu.model.toGlobal(c, c);
    return { x: c.x, y: c.y }; }).filter(c => c && c.x > 0 && c.y > 0 && c.x < innerWidth && c.y < innerHeight)`;

await withPage(prefab, async (page) => {
    await sleep(1500);
    await page.evaluate(`(() => {
        window.__voices = { live: new Set(), max: 0 };
        const p = HTMLAudioElement.prototype, play = p.play, pause = p.pause;
        p.play = function () { __voices.live.add(this); __voices.max = Math.max(__voices.max, __voices.live.size);
            this.addEventListener('ended', () => __voices.live.delete(this)); return play.call(this); };
        p.pause = function () { __voices.live.delete(this); return pause.call(this); };
    })()`);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let at = await page.evaluate(CENTRES);
    for (let i = 0; i < 100; i++) {
        if (i % 10 === 0) at = await page.evaluate(CENTRES);
        if (!at.length) break;
        const c = at[Math.floor(random() * at.length)];
        const end = random() < 0.1 ? 'cancel' : 'up';
        const dx = random() < 0.25 ? (random() - 0.5) * 300 : 0;
        const dy = dx ? (random() - 0.5) * 300 : 0;
        await page.evaluate(`window.mizu.pointer('down', ${c.x}, ${c.y})`);
        await sleep(random() < 0.1 ? 700 : 30);
        if (dx) await page.evaluate(`window.mizu.pointer('move', ${c.x + dx}, ${c.y + dy})`);
        await page.evaluate(`window.mizu.pointer('${end}', ${c.x + dx}, ${c.y + dy})`);
        await sleep(random() < 0.2 ? 600 : 60);
    }
    await page.waitFor(`!${STATE}.playing`, 40000, 200).catch(() => {});
    await sleep(1500);
    const state = await page.evaluate(STATE);
    check(!state.playing, `rests after the clicking (idle ${state.idleIndex})`);
    check(!state.enable.includes('none action apply'), 'no hold is left behind');
    const usable = await page.evaluate(`__mizu.engine.zones.filter(z => __mizu.engine.hint(z)).length`);
    check(usable > 0 || state.idleIndex !== 0, `${usable} zones still usable`);
    const voices = await page.evaluate('__voices.max');
    check(voices <= 1, `one voice at a time (at most ${voices})`);
    noErrors(page);
});

await withPage('aerbien_3', async (page) => {
    await sleep(1500);
    await page.evaluate(`(() => { const z = __mizu.engine.zones.find(z => z.type === 3); window.__z = z; })()`);
    const p = await page.evaluate(`(() => { const h = __mizu.hotspots.find(h => h.zone === __z); const b = h && computeHotspotBounds(h);
        if (!b) return null; const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
        __mizu.model.internalModel.localTransform.apply(c, c); __mizu.model.toGlobal(c, c);
        return { x: c.x, y: c.y, hit: findHotspotAtPoint(c)?.part, part: h.part }; })()`);
    check(p?.hit === p?.part, `aerbien_3 long-press zone ${p?.part} is hit (${p?.hit})`);
    await page.evaluate(`window.mizu.pointer('down', ${p.x}, ${p.y})`);
    await sleep(1600);
    const action = await page.evaluate('__mizu.engine.lastAction');
    check(action === 'touch_drag1', `1 s hold plays its first step (${action})`);
    await page.evaluate(`window.mizu.pointer('up', ${p.x}, ${p.y})`);
    noErrors(page);
});

await withPage('baifeng_2', async (page) => {
    await sleep(1500);
    await page.evaluate('window.mizu.state(9)');
    const played = await page.waitFor(`__mizu.engine.lastAction === 'touch_drag9'`, 20000, 100).then(() => true, () => false);
    check(played, `pose 9 of baifeng_2 chains into touch_drag9 near the end of its idle (${await page.evaluate('__mizu.engine.lastAction')})`);
    noErrors(page);
});
console.log(pass ? `\nPASS stress on ${prefab}` : `\nFAIL stress on ${prefab}`);
process.exit(pass ? 0 : 1);
