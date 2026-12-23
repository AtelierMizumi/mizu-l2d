// Click policy in the browser, as the game behaves (docs/GAME-LOGIC.md):
// a hinted zone does something; while its action plays no hint promises what
// will be refused; when it ends the model takes clicks again.
// Run: node tests/probe/p0_busy.mjs [prefab=gaoxiong_7] [clicks=8]
import { withPage } from './_env.mjs';

const prefab = process.argv[2] || 'gaoxiong_7';
const ROUNDS = Number(process.argv[3] || 8);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// on-screen point of every hinted zone, as the hit test sees it
const ZONES = `__mizu.hotspots
    .filter(h => h.zone && h.index >= 0 && isMeshShown(h.index) && !getIdleBlacklistedParts().has(h.part))
    .map(h => { const kind = __mizu.engine.hint(h.zone); const b = computeHotspotBounds(h); if (!kind || !b) return null;
        const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
        __mizu.model.internalModel.localTransform.apply(c, c);
        __mizu.model.toGlobal(c, c);
        return { part: h.part, kind, x: Math.round(c.x), y: Math.round(c.y),
                 ok: findHotspotAtPoint(c) === h && document.elementFromPoint(c.x, c.y) === __mizu.app.view }; })
    .filter(z => z && z.ok)`;
const STATE = '__mizu.engine.state()';
const MARK = `JSON.stringify([${STATE}, __mizu.engine.values(), __mizu.engine.lastAction, __log.started.length])`;

let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };

await withPage(prefab, async (page) => {
    await page.waitFor('!__mizu.dialogue.playing', 25000).catch(() => {});
    await page.evaluate(`(() => {
        window.__log = { started: [] };
        __mizu.model.internalModel.motionManager.on('motionStart', g => __log.started.push(g));
    })()`);
    await sleep(1500);
    const mouse = (type, x, y) => page.send('Input.dispatchMouseEvent',
        { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    const click = async (z) => {
        await mouse('mouseMoved', z.x, z.y);
        await mouse('mousePressed', z.x, z.y);
        await sleep(80);
        await mouse('mouseReleased', z.x, z.y);
    };
    const playingEnds = () => page.waitFor(`!${STATE}.playing`, 40000, 100).then(() => true, () => false);

    let fired = 0;
    for (let i = 0; i < ROUNDS; i++) {
        const zones = (await page.evaluate(ZONES)).filter(z => z.kind === 'click');
        if (!zones.length) break;
        const z = zones[(i * 7) % zones.length];
        const before = await page.evaluate(MARK);
        await click(z);
        await sleep(200);
        check(await page.evaluate(MARK) !== before, `${z.part}: a hinted click does something`);
        const state = await page.evaluate(STATE);
        if (!state.playing) continue;
        fired++;
        // a second click while it plays: refused unless still hinted
        const offered = (await page.evaluate(ZONES)).filter(o => o.part !== z.part && o.kind === 'click');
        if (!offered.length) {
            const started = await page.evaluate('__log.started.length');
            await click(z);
            await sleep(100);
            // a 0.8 s motion can be over by now: then this click was a new one
            if (await page.evaluate(`${STATE}.playing`)) {
                check(await page.evaluate(`${STATE}.action`) === state.action && await page.evaluate('__log.started.length') === started,
                    `nothing is offered or cuts in while ${state.action} plays`);
            }
        } else {
            const mark = await page.evaluate(MARK);
            await click(offered[0]);
            await sleep(300);
            check(await page.evaluate(MARK) !== mark, `${offered[0].part} is offered during ${state.action} and does something`);
        }
        const running = await page.evaluate(`${STATE}.action`);
        const t0 = Date.now();
        check(await playingEnds(), `${running} ends and unlocks (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        await sleep(600);
    }
    check(fired > 0, `${fired} actions played`);
    const errors = page.consoleLogs().filter(l => /^\[(exception|error)\]/.test(l) && !/404|Failed to load resource/.test(l));
    check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
});
console.log(pass ? `\nPASS click policy on ${prefab}` : `\nFAIL click policy on ${prefab}`);
process.exit(pass ? 0 : 1);
