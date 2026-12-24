// Unit tests for web/engine/preload.js: which motions are loaded first, and one
// at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../../web/engine/preload.js', import.meta.url), 'utf8'));
const { preloadOrder, createPreloader } = globalThis.window.MizuEngine;

const flush = () => new Promise(r => setImmediate(r));

// Host whose idle slots and loads are released by hand.
function env(order) {
    const loads = []; // { group, done(ok) }
    const idleQueue = [];
    const preloader = createPreloader({
        order,
        load: (group) => new Promise((resolve, reject) => {
            loads.push({ group, done: (ok) => (ok instanceof Error ? reject(ok) : resolve(ok)) });
        }),
        idle: (fn) => idleQueue.push(fn),
    });
    return {
        preloader, loads, idleQueue,
        async idle() { idleQueue.shift()?.(); await flush(); },
        async finish(ok = true) { loads.at(-1).done(ok); await flush(); },
        started: () => loads.map(l => l.group),
    };
}

test('order: zones usable in this pose, then the other zones, then everything else', () => {
    const zones = [
        { actions: ['touch_idle9'], usable: false },
        { actions: ['touch_head'], usable: true },
        { actions: ['Touch_Idle1', 'touch_bye'], usable: true },
        { actions: ['not_a_motion', '', null], usable: true },
    ];
    const groups = ['idle', 'login', 'touch_bye', 'touch_head', 'touch_idle1', 'touch_idle9'];
    assert.deepEqual(preloadOrder(zones, groups),
        ['touch_head', 'touch_idle1', 'touch_bye', 'touch_idle9', 'idle', 'login']);
});

test('loads one motion at a time, each in its own idle slot', async () => {
    const e = env(['a', 'b']);
    e.preloader.start();
    assert.deepEqual(e.started(), []); // waits for the first idle slot
    await e.idle();
    assert.deepEqual(e.started(), ['a']);
    assert.equal(e.idleQueue.length, 0); // nothing is queued while "a" loads
    await e.finish();
    await e.idle();
    assert.deepEqual(e.started(), ['a', 'b']);
    await e.finish();
    assert.equal(e.idleQueue.length, 0);
    assert.deepEqual([...e.preloader.loaded()], ['a', 'b']);
});

test('promote puts a group next', async () => {
    const e = env(['a', 'b', 'c']);
    e.preloader.start();
    await e.idle();
    e.preloader.promote('c');
    e.preloader.promote('a'); // loading already
    await e.finish();
    await e.idle();
    assert.deepEqual(e.started(), ['a', 'c']);
    await e.finish();
    e.preloader.promote('c'); // loaded already
    await e.idle();
    assert.deepEqual(e.started(), ['a', 'c', 'b']);
});

test('reorder changes what is still waiting and loads nothing twice', async () => {
    const e = env(['a', 'b', 'c']);
    e.preloader.start();
    await e.idle();
    await e.finish();
    e.preloader.reorder(['c', 'a', 'b']);
    await e.idle();
    await e.finish();
    await e.idle();
    assert.deepEqual(e.started(), ['a', 'c', 'b']);
});

test('stop during a load drops its result and loads nothing more', async () => {
    const e = env(['a', 'b']);
    e.preloader.start();
    await e.idle();
    e.preloader.stop();
    await e.finish();
    assert.equal(e.preloader.loaded().size, 0);
    assert.equal(e.idleQueue.length, 0);
    e.preloader.promote('b');
    e.preloader.start();
    assert.equal(e.idleQueue.length, 0); // the character is gone
});

test('stop before an idle slot comes: the slot does nothing', async () => {
    const e = env(['a']);
    e.preloader.start();
    e.preloader.stop();
    await e.idle();
    assert.deepEqual(e.started(), []);
});

test('a failed load is skipped, and tried again on demand', async () => {
    const e = env(['a', 'b']);
    e.preloader.start();
    await e.idle();
    await e.finish(false);
    await e.idle();
    await e.finish(new Error('network'));
    assert.deepEqual(e.started(), ['a', 'b']);
    assert.equal(e.idleQueue.length, 0); // not retried in a loop
    assert.equal(e.preloader.loaded().size, 0);
    e.preloader.promote('a');
    await e.idle();
    await e.finish();
    assert.deepEqual([...e.preloader.loaded()], ['a']);
});
