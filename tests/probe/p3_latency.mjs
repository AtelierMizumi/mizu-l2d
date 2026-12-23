// Times a click to the first frame that shows its motion. Real input events,
// the button held for 90 ms as a person does. Per zone:
//   cold  the motion file is not loaded yet
//   warm  it is
//   busy  warm, clicked while another motion plays ("dropped" when nothing starts)
// "change" is the end of the first rendered frame in which the new motion has
// any weight; "10 %" the first one with a tenth of it (motions fade in). The
// firing event is the press, or the release for zones that can also be dragged.
// Voice lines are left out. Not part of run-all: numbers mean nothing while
// something else uses the machine.
// Run: node tests/probe/p3_latency.mjs [prefab...] [--runs 3] [--max 50] [--zones a,b]
import { withPage } from './_env.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const i = args.indexOf(name);
    return i < 0 ? fallback : args.splice(i, 2)[1];
};
const RUNS = Number(option('--runs', 3));
const MAX_MS = Number(option('--max', 50));
const ONLY = option('--zones', '').split(',').filter(Boolean);
const PREFABS = args.length ? args : ['gaoxiong_7', 'antu_2'];
const HOLD_MS = 90;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SETUP = `(() => {
    const mm = __mizu.model.internalModel.motionManager;
    window.__lat = null;
    const at = (key) => (e) => { if (__lat) __lat[key] ??= e.timeStamp; };
    window.addEventListener('pointerdown', at('down'), true);
    window.addEventListener('pointerup', at('up'), true);
    const play = StateManager.playAction;
    StateManager.playAction = function (...a) { if (__lat && a[0] === __lat.action) __lat.fire ??= performance.now(); return play.apply(this, a); };
    mm.on('motionStart', (group, index) => {
        if (!__lat || __lat.fire === undefined || __lat.motion) return;
        __lat.start = performance.now();
        __lat.motion = mm.motionGroups[group][index];
        __lat.motion._lastWeight = 0; // left over from its last run
    });
    __mizu.app.ticker.add(() => { // after the page's tick and the render
        const w = __lat?.motion?._lastWeight ?? 0;
        if (w > 0) __lat.change ??= performance.now();
        if (w >= 0.1) __lat.tenth ??= performance.now();
    }, null, -100);
    __mizu.dialogue.load(null);
})()`;

const zonesExpr = `(() => {
    const seen = new Set();
    const groups = new Set(Object.keys(__mizu.model.internalModel.settings.motions));
    return __mizu.hotspots.filter(h => {
        if (h.index < 0 || !groups.has(h.action) || seen.has(h.action)) return false;
        if (h.zone && (h.zone.trigger.type !== 2 || __mizu.engine.hint(h.zone) !== 'click')) return false;
        if (!centre(h)) return false;
        seen.add(h.action);
        return true;
    }).map(h => h.action);
})()`;
const HELPERS = `window.centre = (h) => {
    const b = computeHotspotBounds(h);
    if (!b) return null;
    const c = new PIXI.Point(b.x + b.w / 2, b.y + b.h / 2);
    __mizu.model.internalModel.localTransform.apply(c, c);
    __mizu.model.toGlobal(c, c);
    const on = c.x >= 0 && c.y >= 0 && c.x < innerWidth && c.y < innerHeight;
    return on && findHotspotAtPoint(c)?.action === h.action ? { x: c.x, y: c.y } : null;
};`;
const RESTING = `(() => { const mm = __mizu.model.internalModel.motionManager;
    return mm.state.currentGroup === mm.groups.idle && StateManager.currentState === 0; })()`;

async function rest(page) {
    await page.evaluate('StateManager.reset()');
    await page.waitFor(RESTING, 40000, 50);
    await sleep(1100); // the usual cooldown
}

async function click(page, action, mode) {
    await rest(page);
    if (mode === 'cold') {
        await page.evaluate(`__mizu.model.internalModel.motionManager.motionGroups[${JSON.stringify(action)}] = []`);
    } else {
        await page.evaluate(`__mizu.model.internalModel.motionManager.loadMotion(${JSON.stringify(action)}, 0).then(() => 0)`);
    }
    if (mode === 'busy') {
        const other = action === 'touch_head' ? 'touch_body' : 'touch_head';
        await page.evaluate(`StateManager.playAction('${other}')`);
        await sleep(700);
    }
    const p = await page.evaluate(`centre(__mizu.hotspots.find(h => h.action === ${JSON.stringify(action)} && centre(h)) ?? {index: -1})`);
    if (!p) return null;
    const mouse = (type) => page.send('Input.dispatchMouseEvent',
        { type, ...p, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    await mouse('mouseMoved');
    await sleep(60);
    await page.evaluate(`__lat = { action: ${JSON.stringify(action)} }`);
    await mouse('mousePressed');
    await sleep(HOLD_MS);
    await mouse('mouseReleased');
    await page.waitFor('__lat.tenth !== undefined', 1500, 25).catch(() => {});
    const t = await page.evaluate('({ down: __lat.down, up: __lat.up, fire: __lat.fire, start: __lat.start, change: __lat.change, tenth: __lat.tenth })');
    await page.evaluate('__lat = null');
    if (t.change === undefined) return { dropped: true };
    const event = t.up !== undefined && t.fire >= t.up && t.fire - t.up < 5 ? t.up : t.down;
    return {
        on: event === t.up ? 'release' : 'press',
        'down->fire': t.fire - t.down, 'fire->start': t.start - t.fire, 'start->change': t.change - t.start,
        'down->change': t.change - t.down, 'event->change': t.change - event, 'event->10%': t.tenth - event,
    };
}

const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const spread = (list) => `${median(list).toFixed(0)} (${Math.min(...list).toFixed(0)}-${Math.max(...list).toFixed(0)})`;
const STEPS = ['down->fire', 'fire->start', 'start->change', 'down->change', 'event->change', 'event->10%'];

let pass = true;
for (const prefab of PREFABS) {
    const rows = new Map(); // "action mode" -> results
    let gpu = '';
    for (let run = 0; run < RUNS; run++) {
        await withPage(prefab, async (page) => {
            gpu = page.gpu ?? '';
            await page.waitFor('!!__mizu.engine', 20000);
            await page.evaluate(HELPERS);
            await page.evaluate(SETUP);
            await rest(page);
            const zones = ONLY.length ? ONLY : (await page.evaluate(zonesExpr)).slice(0, 10);
            for (const action of zones) {
                for (const mode of ['cold', 'warm', 'busy']) {
                    const key = `${action} ${mode}`;
                    if (!rows.has(key)) rows.set(key, []);
                    rows.get(key).push(await click(page, action, mode));
                }
            }
        });
    }
    console.log(`\n${prefab}: ms, median (min-max) of ${RUNS} runs, ${gpu}`);
    console.log(['zone', 'mode', 'fires on', ...STEPS].join(' | '));
    for (const [key, results] of rows) {
        const ok = results.filter(r => r && !r.dropped);
        const [action, mode] = key.split(' ');
        const note = ok.length ? ok[0].on : results.some(Boolean) ? 'dropped' : 'not on screen';
        console.log([action, mode, note, ...(ok.length ? STEPS.map(s => spread(ok.map(r => r[s]))) : [])].join(' | ')
            + (ok.length && ok.length < results.length ? ` | ${results.length - ok.length} dropped` : ''));
    }
    for (const mode of ['cold', 'warm', 'busy']) {
        const all = [...rows].filter(([k]) => k.endsWith(' ' + mode)).flatMap(([, r]) => r).filter(Boolean);
        const ok = all.filter(r => !r.dropped);
        const late = ok.filter(r => r['event->change'] > MAX_MS).length;
        if (late || ok.length < all.length) pass = false;
        console.log(`${mode}: ${ok.length ? STEPS.map(s => `${s} ${spread(ok.map(r => r[s]))}`).join(', ') : 'nothing fired'}; ${all.length - ok.length} of ${all.length} dropped, ${late} above ${MAX_MS} ms`);
    }
}
console.log(pass ? '\nPASS click latency' : '\nFAIL click latency');
process.exit(pass ? 0 : 1);
