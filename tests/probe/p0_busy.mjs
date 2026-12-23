// P0-2 acceptance probe, click policy of 2026-12-23 (AC-2.1/2.2/2.4): a click
// during a running motion and voice switches to the new one at once, a press on
// a click-only zone does not wait for the release, and wild clicking leaves the
// model in a clean idle with one voice at a time.
// Cooldowns (AC-2.3) are pinned by engine unit tests (fake clocks).
// Run: node tests/probe/p0_busy.mjs [prefab=gaoxiong_7] [clicks=100]
import { withPage } from './_env.mjs';

const prefab = process.argv[2] || 'gaoxiong_7';
const CLICKS = Number(process.argv[3] || 100);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// on-screen point of every zone a click may fire now; `press`: fires on the down
const ZONES = `__mizu.hotspots
    .filter(h => h.index >= 0 && h.action && (!h.zone
        || ([2, 6].includes(h.zone.trigger.type) && __mizu.engine.canFire(h.zone, { interrupting: true }))))
    .map(h => { const b = computeHotspotBounds(h); if (!b) return null;
        const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
        __mizu.model.internalModel.localTransform.apply(c, c);
        __mizu.model.toGlobal(c, c);
        const hit = findHotspotAtPoint(c);
        return { action: h.action, press: !h.zone || !h.zone.param, x: Math.round(c.x), y: Math.round(c.y),
                 ok: hit === h && document.elementFromPoint(c.x, c.y) === __mizu.app.view // not below a button
                     && c.x >= 0 && c.y >= 0 && c.x < innerWidth && c.y < innerHeight }; })
    .filter(z => z && z.ok)`;
const IDLE = `(() => { const mm = __mizu.model.internalModel.motionManager;
    return (mm.state.currentGroup === undefined || mm.state.currentGroup === mm.groups.idle)
        && interactionGroup() === null && performance.now() >= __mizu.dialogue.busyUntil; })()`;

let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };

await withPage(prefab, async (page) => {
    await page.waitFor('!__mizu.dialogue.playing', 25000).catch(() => {});
    await page.evaluate(`(() => {
        window.__log = { hits: [], fired: [], started: [], voices: new Set(), maxVoices: 0 };
        const orig = StateManager.playAction;
        StateManager.playAction = function (a, z) { __log.fired.push(a); return orig.call(this, a, z); };
        __mizu.model.internalModel.motionManager.on('motionStart', g => __log.started.push(g));
        // what was under the pointer when the press arrived: zones move with the model
        window.addEventListener('pointerdown', (e) => {
            const h = e.target === __mizu.app.view ? findHotspotAtPoint(canvasPoint(e)) : null;
            __log.hits.push(h ? { action: h.action, may: !h.zone || engineTriggers.wouldFire(h.zone) } : null);
        }, true);
        const p = HTMLAudioElement.prototype, play = p.play, pause = p.pause;
        p.play = function () { __log.voices.add(this); __log.maxVoices = Math.max(__log.maxVoices, __log.voices.size);
            this.addEventListener('ended', () => __log.voices.delete(this)); return play.call(this); };
        p.pause = function () { __log.voices.delete(this); return pause.call(this); };
    })()`);
    const zones = await page.evaluate(ZONES);
    const first = zones.find(z => z.action === 'touch_head') ?? zones[0];
    if (!first) throw new Error('no click zone on screen');
    const mouse = (type, x, y) => page.send('Input.dispatchMouseEvent',
        { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    const press = async (z) => { await mouse('mouseMoved', z.x, z.y); await mouse('mousePressed', z.x, z.y); };
    const fired = () => page.evaluate('__log.fired.slice()');

    // 1. the press fires a click-only zone; the release adds nothing
    await press(first);
    if (first.press) check((await fired()).join() === first.action, `press alone fires ${first.action}`);
    await mouse('mouseReleased', first.x, first.y);
    check((await fired()).join() === first.action, `one click fires ${first.action} once`);
    await page.waitFor(`interactionGroup() !== null || __log.started.length > 0`, 8000, 20);

    // 2. another zone during that motion takes over
    await sleep(300);
    check(await page.evaluate('interactionBusy()'), 'the first interaction is still running');
    // the model moves during the motion, so a press can miss the point measured
    // just before, or a button may lie over it: aim again until one lands on another zone
    let second = null;
    for (let i = 0; i < 10 && !second; i++) {
        const target = (await page.evaluate(ZONES)).find(z => z.action !== first.action);
        if (!target) { await sleep(100); continue; }
        await press(target);
        await mouse('mouseReleased', target.x, target.y);
        const hit = await page.evaluate('__log.hits.at(-1)');
        if (hit?.may && hit.action !== first.action) second = hit;
        else console.log(`  aimed at ${target.action}, pressed ${hit ? `${hit.action} (may fire: ${hit.may})` : 'no zone'}`);
    }
    check(second !== null, 'a press lands on another zone while it runs');
    const both = await fired();
    check(both.join() === [first.action, second?.action].join(), `click on ${second?.action} fires during ${first.action} (${both})`);
    await page.waitFor(`__log.started.length >= 2`, 8000, 20).catch(() => {});
    check((await page.evaluate('__log.started.length')) >= 2, 'its motion starts');

    // 3. wild clicking: zones and empty places at random, then rest
    const box = await page.evaluate('({ w: innerWidth, h: innerHeight })');
    const before = (await fired()).length;
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < CLICKS; i++) {
        const at = await page.evaluate(ZONES);
        const z = at.length && random() < 0.7 ? at[Math.floor(random() * at.length)]
            : { x: Math.round(random() * (box.w - 1)), y: Math.round(random() * (box.h - 1)) };
        await press(z);
        await sleep(30);
        await mouse('mouseReleased', z.x, z.y);
        await sleep(50);
    }
    const count = (await fired()).length - before;
    check(count > CLICKS / 20, `${count} actions fired by ${CLICKS} random clicks`);
    const longest = await page.evaluate(`Math.max(...Object.values(__mizu.model.internalModel.motionManager.__mizuDurations))`);
    const group = await page.evaluate('interactionGroup()');
    await page.waitFor(IDLE, longest + 15000).then(() => check(true, `rests after ${group ?? 'the last line'}`),
        async () => check(false, `never rests: ${await page.evaluate(`JSON.stringify({ g: interactionGroup(), s: engineState.describe(), i: StateManager.currentIdleGroup })`)}`));
    await sleep(1000);
    const end = await page.evaluate(`({ pose: engineState.current() === StateManager.currentState,
        idle: engineState.idleGroup() === __mizu.model.internalModel.motionManager.groups.idle,
        running: engineState.running(), voices: __log.maxVoices })`);
    check(end.pose && end.idle, 'engine, page and library agree on the pose');
    check(end.voices <= 1, `one voice at a time (at most ${end.voices})`);
    const errors = page.consoleLogs().filter(l => /^\[(exception|error)\]/.test(l) && !/404|Failed to load resource/.test(l));
    check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
});
console.log(pass ? `\nPASS click policy on ${prefab}` : `\nFAIL click policy on ${prefab}`);
process.exit(pass ? 0 : 1);
