// Preload probe: every motion is loaded in the background with the likely ones
// first, a character change in the middle of it leaves nothing behind, and a
// motion whose load failed is fetched again when it is asked for.
// Run: node tests/probe/p3_preload.mjs [prefab=gaoxiong_7] [other=antu_2]
import { withPage } from './_env.mjs';

const prefab = process.argv[2] || 'gaoxiong_7';
const other = process.argv[3] || 'antu_2';
let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
const errorsOf = (page) => page.consoleLogs().filter(l => /^\[(exception|error)\]/.test(l) && !/Failed to load resource/.test(l));
const ALL = `preloader && preloader.loaded().size === Object.keys(__mizu.model.internalModel.settings.motions).length`;

await withPage(prefab, async (page) => {
    // the page says which motions arrive, in order
    await page.evaluate(`(() => { window.__order = [];
        __mizu.model.internalModel.motionManager.on('motionLoaded', g => __order.push(g)); })()`);
    // 1. change the character while its motions are loading
    await page.waitFor('preloader && preloader.loaded().size >= 2', 20000, 10);
    const half = await page.evaluate(`({ old: preloader.loaded().size,
        all: Object.keys(__mizu.model.internalModel.settings.motions).length })`);
    await page.evaluate(`(() => { window.__old = preloader; window.mizu.model('${other}'); })()`);
    await page.waitFor(`JSON.parse(window.mizu.status()).prefab === '${other}'`, 40000, 50);
    const stopped = await page.evaluate('__old.loaded().size');
    await page.waitFor(ALL, 60000);
    const later = await page.evaluate('__old.loaded().size');
    check(stopped === later, `the old character stops loading (${later} of ${half.all}, ${half.old} when the change was asked for)`);
    check(errorsOf(page).length === 0, `no page errors ${errorsOf(page).slice(0, 2).join(' | ')}`);
});

await withPage(prefab, async (page) => {
    // 2. one motion cannot be fetched
    await page.send('Network.enable');
    await page.send('Network.setBlockedURLs', { urls: ['*touch_special*'] });
    await page.evaluate(`window.mizu.model('${other}')`);
    await page.waitFor(`JSON.parse(window.mizu.status()).prefab === '${other}'`, 40000, 50);
    await page.evaluate(`(() => { window.__order = [];
        __mizu.model.internalModel.motionManager.on('motionLoaded', g => __order.push(g)); })()`);
    const total = await page.evaluate('Object.keys(__mizu.model.internalModel.settings.motions).length');
    await page.waitFor(`preloader.loaded().size === ${total} - 1`, 60000);
    check(true, `the other ${total - 1} motions load around a failed one`);
    const order = await page.evaluate('__order');
    const usable = await page.evaluate(`hotspots.filter(h => h.action && (h.index < 0 || (isMeshShown(h.index) && (!h.zone || engineState.canFire(h.zone, { interrupting: true }))))).map(h => h.action)`);
    const last = Math.max(...usable.map(a => order.indexOf(a)));
    const rest = order.findIndex(g => /^(login|mail|wedding)$/.test(g));
    check(last < rest, `zones usable now come first (last of them at ${last}, the first other motion at ${rest})`);
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.evaluate(`window.mizu.motion('touch_special')`);
    await page.waitFor(`__mizu.model.internalModel.motionManager.state.currentGroup === 'touch_special'`, 5000, 20)
        .then(() => check(true, 'the failed motion plays once it can be fetched'), () => check(false, 'the failed motion plays once it can be fetched'));
});
console.log(pass ? `\nPASS preload on ${prefab}` : `\nFAIL preload on ${prefab}`);
process.exit(pass ? 0 : 1);
