// The prop menu opens, lists what it can switch, and a part it hides is hidden.
// The language can change while a character is loaded.
// Run: node tests/probe/p3_menu.mjs [prefab=gaoxiong_7]
import { withPage } from './_env.mjs';

let pass = true;
const check = (ok, label) => { if (!ok) pass = false; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); };
await withPage(process.argv[2] || 'gaoxiong_7', async (page) => {
    await page.evaluate(`document.getElementById('prop-toggle').click()`);
    const buttons = await page.evaluate(`document.querySelectorAll('#costume-list .costume-item-btn').length`);
    check(buttons > 0, `the menu lists ${buttons} poses and parts`);
    const part = await page.evaluate(`(() => {
        const parts = __mizu.model.internalModel.coreModel._model.parts;
        const names = () => [...document.querySelectorAll('#costume-list .costume-item-btn')];
        const find = () => names().find(b => /\\(/.test(b.querySelector('.costume-title').textContent) && /^(ON|OFF)$/.test(b.querySelector('.costume-tag').textContent));
        const b = find();
        if (!b) return null;
        const id = b.querySelector('.costume-title').textContent.match(/\\(([^)]+)\\)$/)[1];
        const before = parts.opacities[parts.ids.indexOf(id)];
        b.click();
        return { id, before, after: parts.opacities[parts.ids.indexOf(id)] };
    })()`);
    if (part) check((part.before > 0.5) !== (part.after > 0.5), `its button switches ${part.id} (${part.before} to ${part.after})`);
    else console.log('SKIP this character has no part the menu knows');
    const lang = await page.evaluate(`window.mizu.lang('en')`);
    check(lang === '"en"', 'the language changes with a character loaded');
    // names come from downloaded model files: they are text, never markup
    const names = await page.evaluate(`(async () => {
        const im = __mizu.model.internalModel, parts = im.coreModel._model.parts;
        const evil = '<img src=x onerror="window.__ran = (window.__ran || 0) + 1">';
        const motions = im.settings.motions, id = parts.ids[0];
        im.settings.motions = { ['dance' + evil]: motions.idle, ...motions };
        parts.ids[0] = 'coat' + evil;
        PropManager.renderCostumes();
        await new Promise(r => setTimeout(r, 300));
        const list = document.getElementById('costume-list');
        const shown = (text) => [...list.querySelectorAll('span')].some(e => e.textContent.includes(text));
        const out = { images: list.querySelectorAll('img').length, ran: window.__ran ?? 0,
            motion: shown('dance' + evil), part: shown('coat' + evil) };
        im.settings.motions = motions;
        parts.ids[0] = id;
        PropManager.renderCostumes();
        return out;
    })()`);
    check(names.images === 0 && names.ran === 0, `markup in a name creates nothing (${names.images} images, ran ${names.ran} times)`);
    check(names.motion && names.part, 'such names are shown as they are');
    const errors = page.consoleLogs().filter(l => l.startsWith('[exception]'));
    check(errors.length === 0, `no exceptions ${errors[0] ?? ''}`.slice(0, 160));
}).catch(e => check(false, e.message.slice(0, 160)));
process.exit(pass ? 0 : 1);
