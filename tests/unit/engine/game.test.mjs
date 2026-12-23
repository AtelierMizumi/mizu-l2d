// The game's interaction rules (docs/GAME-LOGIC.md). P = live2dpainting.lua,
// D = live2ddrag.lua. Zone shapes are those of skins.json drags[].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../../web/engine/game.js', import.meta.url), 'utf8'));
const { createGame } = globalThis.window.MizuEngine;

const click = (part, action, extra = {}) => ({
    part, param: 'empty', range: [0, 1], rangeAbs: true, smooth: 0.1, revert: -1, limitTime: 1,
    ignoreAction: true, trigger: { type: 2, action }, ...extra,
});

function setup(drags, { motions = null, params = {} } = {}) {
    const log = [];
    const idles = [];
    const host = {
        play: (a) => { if (motions && !motions.includes(a)) return false; log.push(a); return true; },
        setIdle: (n) => idles.push(n),
        getParam: (n) => params[n] ?? 0,
        has: (a) => !motions || motions.includes(a),
    };
    const game = createGame({ drags, host });
    const run = (ms) => { for (let t = 0; t < ms; t += 20) game.step(20); };
    const tap = (part) => { game.press(part, 100, 100); run(60); game.release(100, 100); run(20); };
    const value = (name) => game.values().find(v => v.name === name)?.value;
    return { game, log, idles, run, tap, value, host };
}

test('P:324 an action is refused while another plays, and accepted after it ends', () => {
    const t = setup([click('A', 'touch_idle1'), click('B', 'touch_idle2')]);
    t.tap('A');
    t.tap('B');
    assert.deepEqual(t.log, ['touch_idle1']);
    t.game.finish();
    t.run(1100); // triggerAction: a refused zone still cools down for limitTime
    t.tap('B');
    assert.deepEqual(t.log, ['touch_idle1', 'touch_idle2']);
});

test('P:324 a focus zone may cut the running action', () => {
    const t = setup([click('A', 'touch_idle1'), click('B', 'touch_idle2',
        { ignoreAction: false, trigger: { type: 2, action: 'touch_idle2', focus: true, down: true } })]);
    t.tap('A');
    t.run(250); // onListenerTrigger: any action start cools every zone 0.2 s
    t.tap('B');
    assert.deepEqual(t.log, ['touch_idle1', 'touch_idle2']);
});

test('applyActiveData: the lists take effect after the zone fires and filter action names', () => {
    const t = setup([
        click('A', 'touch_drag1', { ignore: ['idle', 'touch_body'], enable: [] }),
        click('B', 'touch_body'),
    ]);
    t.tap('A'); // "idle" in its own list does not refuse it
    assert.deepEqual(t.log, ['touch_drag1']);
    t.game.finish();
    t.tap('B');
    assert.deepEqual(t.log, ['touch_drag1']);
    assert.equal(t.game.play('touch_body'), false);
});

test('applyActiveData: an absent list keeps the previous one, an empty list clears it', () => {
    const t = setup([
        click('A', 'a', { ignore: ['x'] }), click('K', 'k'), click('C', 'c', { ignore: [] }), click('X', 'x'),
    ]);
    for (const p of ['A', 'K']) { t.tap(p); t.game.finish(); t.run(250); }
    t.tap('X');
    assert.deepEqual(t.log, ['a', 'k']);
    t.run(1100);
    t.tap('C'); t.game.finish();
    t.run(1100);
    t.tap('X');
    assert.deepEqual(t.log, ['a', 'k', 'c', 'x']);
});

test('D onEventCallback: idle applies at once; the same idle again does nothing without repeatFlag', () => {
    const t = setup([click('A', 'a', { idle: 3 })]);
    t.tap('A');
    assert.deepEqual(t.idles, [3]);
    t.game.finish();
    t.run(1100);
    t.tap('A');
    assert.deepEqual(t.log, ['a']);
});

test('P slot19: an empty action still applies its data', () => {
    const t = setup([click('A', '', { idle: 2 })]);
    t.tap('A');
    assert.deepEqual(t.log, []);
    assert.deepEqual(t.idles, [2]);
});

test('D checkClickAction: a release after 0.5 s or 30 px is not a click; down fires on press', () => {
    const t = setup([click('A', 'a'), click('B', 'b', { trigger: { type: 2, action: 'b', down: true } })]);
    t.game.press('A', 0, 0); t.run(700); t.game.release(0, 0);
    t.run(20);
    t.game.press('A', 0, 0); t.run(40); t.game.release(50, 0);
    assert.deepEqual(t.log, []);
    t.game.press('B', 0, 0);
    assert.deepEqual(t.log, ['b']);
});

test('D setAbleWithFlag: nothing else plays while a zone is held', () => {
    const t = setup([click('A', 'a')]);
    t.game.press('A', 0, 0); t.run(40);
    assert.equal(t.game.play('main_1'), false);
    t.game.release(0, 0); t.run(20);
    assert.deepEqual(t.log, ['a']);
});

test('D updateTrigger type 3: each step fires once its hold time is reached', () => {
    const t = setup([click('A', null, { trigger: { type: 3, actionList: [{ action: 's1', time: 0.5 }] } })]);
    t.game.press('A', 0, 0);
    t.run(400);
    assert.deepEqual(t.log, []);
    t.run(200);
    assert.deepEqual(t.log, ['s1']);
});

test('D updateDrag and type 1: dragging moves the parameter, holding it at the target fires', () => {
    const t = setup([{ part: 'A', param: 'P', range: [0, 10], rangeAbs: true, smooth: 0.05, revert: -1, limitTime: 1,
        offsetX: 10, trigger: { type: 1, action: 'a', time: 0.2, num: 10 } }]);
    t.game.press('A', 0, 0);
    t.game.move(100, 0);
    t.run(500);
    assert.deepEqual(t.log, ['a']);
    assert.equal(t.value('P'), 10);
});

test('D updateStateData: revertIdle returns the parameter to its start when the idle changes', () => {
    const t = setup([
        { part: 'A', param: 'P', range: [0, 1], smooth: 0, revert: -1, limitTime: 1, revertIdle: true, trigger: { type: 2, target: 1 } },
        click('B', 'b', { idle: 4 }),
    ]);
    t.tap('A'); t.run(100);
    assert.equal(t.value('P'), 1);
    t.tap('B'); t.run(100);
    assert.equal(t.value('P'), 0);
});

test('CustomSmoothValue: a parameter eases linearly over smooth', () => {
    const t = setup([{ part: 'A', param: 'P', range: [0, 1], smooth: 0.4, revert: -1, limitTime: 1, trigger: { type: 2, target: 1 } }]);
    t.game.press('A', 0, 0); t.run(20); t.game.release(0, 0);
    t.run(200);
    assert.ok(Math.abs(t.value('P') - 0.5) < 0.1, String(t.value('P')));
    t.run(300);
    assert.equal(t.value('P'), 1);
});

test('D onListenerEvent: a click zone changes another parameter and a band picks the idle', () => {
    const t = setup([
        { part: 'L', param: 'N', range: [0, 3], smooth: 0, revert: -1, limitTime: 1, trigger: { type: 7 },
            listener: { type: 2, change: [{ mode: 1, keys: ['A'], value: 1 }], apply: { type: 1, bands: [[2, 3, 7]] } } },
        click('A', '', { limitTime: 0.1 }),
    ]);
    t.tap('A'); t.run(300);
    assert.deepEqual(t.idles, []);
    t.tap('A'); t.run(100);
    assert.equal(t.value('N'), 2);
    assert.deepEqual(t.idles, [7]);
});

test('D type 12: an extend rule applies inside lo < v <= hi only', () => {
    const drags = [
        { part: 'R', param: '', ignore: ['a'], trigger: { type: 12, num: [0, 1], parameter: 'Q' } },
        click('A', 'a'),
    ];
    const out = setup(drags, { params: { Q: 0 } });
    out.run(20); out.tap('A');
    assert.deepEqual(out.log, ['a']);
    const in_ = setup(drags, { params: { Q: 1 } });
    in_.run(20); in_.tap('A');
    assert.deepEqual(in_.log, []);
});

test('D type 10: an action fires when the named motion reaches its rate', () => {
    const t = setup([{ part: 'A', param: '', trigger: { type: 10, action: 'b', triggerName: 'idle', triggerIndex: 0, triggerRate: 0.5 } }]);
    t.game.step(20, { motion: { group: 'idle', normalized: 0.2 } });
    assert.deepEqual(t.log, []);
    t.game.step(20, { motion: { group: 'idle', normalized: 0.6 } });
    assert.deepEqual(t.log, ['b']);
});

test('a hint exists only when using the zone now would do something', () => {
    const t = setup([
        click('A', 'a', { ignore: ['b'] }), click('B', 'b'),
        { part: 'D', param: 'P', range: [0, 1], offsetY: 100, revert: -1, limitTime: 1, trigger: { type: 7 } },
        { part: 'N', param: '', trigger: { type: 10, action: 'n' } },
    ]);
    const [a, b, d, n] = t.game.zones;
    assert.deepEqual([t.game.hint(a), t.game.hint(b), t.game.hint(d), t.game.hint(n)], ['click', 'click', 'drag', null]);
    t.tap('A');
    assert.equal(t.game.hint(b), null); // playing
    t.game.finish();
    assert.equal(t.game.hint(b), null); // refused by A's list
});

test('a drag zone without a trigger still drags, and says so', () => {
    const t = setup([{ part: 'D', param: 'P', range: [0, 1], offsetX: 100, smooth: 0, revert: -1 }]);
    assert.equal(t.game.hint(t.game.zones[0]), 'drag');
    t.game.press('D', 0, 0); t.game.move(100, 0); t.run(100);
    assert.equal(t.value('P'), 1);
});

test('a motion the model lacks does not lock the model', () => {
    const t = setup([click('A', 'gone'), click('B', 'b')], { motions: ['b'] });
    t.tap('A');
    t.tap('B');
    assert.deepEqual(t.log, ['b']);
});

test('a menu play ignores the lists but still locks the model until it ends', () => {
    const t = setup([click('A', 'a', { ignore: ['m'] }), click('B', 'b')]);
    t.tap('A'); t.game.finish(); t.run(1100);
    assert.equal(t.game.force('m'), true);
    t.tap('B');
    assert.deepEqual(t.log, ['a', 'm']);
});

test('D checkClickAction: while playing, a focus zone is hinted only for the action it names', () => {
    const t = setup([click('A', 'a'), click('B', 'b', { ignoreAction: false, trigger: { type: 2, action: 'b', focus: true } })]);
    t.tap('A');
    t.run(250);
    assert.equal(t.game.hint(t.game.zones[1]), null);
});

test('a zone whose motion the model lacks is not hinted', () => {
    const t = setup([click('A', 'nope'), click('M', 'main_9')], { motions: ['idle', 'main_3'] });
    assert.equal(t.game.hint(t.game.zones[0]), null);
    assert.equal(t.game.hint(t.game.zones[1]), 'click'); // main_* falls back to main_3
});

test('holding one zone does not hide the other hints', () => {
    const t = setup([click('A', 'a'), click('B', 'b')]);
    t.game.press('A', 0, 0);
    assert.equal(t.game.hint(t.game.zones[1]), 'click');
});

test('two zones on one parameter: the one used last decides its value', () => {
    const t = setup([click('A', 'a', { param: 'P', range: [0, 5], trigger: { type: 2, action: 'a', target: 3 } }),
        click('B', 'b', { param: 'P', range: [0, 5] })]);
    t.tap('A');
    t.run(500);
    assert.equal(t.value('P'), 3);
    assert.equal(t.game.values().filter(v => v.name === 'P').length, 1);
});

test('a hold zone leading to the pose already held is not hinted', () => {
    const t = setup([{ part: 'H', param: 'empty', range: [0, 1], idle: 0, trigger: { type: 3, actionList: [{ action: 'a', time: 1 }] } }]);
    assert.equal(t.game.hint(t.game.zones[0]), null);
});

test('a target on a zone without a parameter changes nothing, so no hint', () => {
    const t = setup([{ part: 'C', param: 'empty', range: [0, 5], trigger: { type: 2, circle: true, target: 5 } }]);
    assert.equal(t.game.hint(t.game.zones[0]), null);
});

test('a click zone that can also be dragged is offered as a click while it can fire', () => {
    const t = setup([click('A', 'a', { param: 'P', offsetY: -150 })]);
    assert.equal(t.game.hint(t.game.zones[0]), 'click');
    t.tap('A');
    assert.deepEqual(t.log, ['a']);
});

test('live2dextend: a board click marks the cell and the game takes another', () => {
    const cells = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ part: 'C' + i, param: 'P' + i, range: [-1, 1], revert: -1,
        limitTime: 1, trigger: { type: 15, index: i } }));
    const t = setup(cells);
    t.tap('C1');
    t.run(500);
    const values = t.game.values().map(v => v.value);
    assert.equal(values[0], 1);
    assert.equal(values.filter(v => v === -1).length, 1);
    assert.equal(t.game.hint(t.game.zones[0]), null);
});

test('a release inside a cooldown still ends the hold', () => {
    const t = setup([click('A', 'a'), { part: '', param: 'W', range: [0, 1], limitTime: 1,
        trigger: { type: 10, action: 'idle', triggerName: 'idle', triggerIndex: 0, triggerRate: 0.5 } }]);
    t.game.press('A', 0, 0);
    t.run(40);
    t.game.step(20, { motion: { group: 'idle', normalized: 0.9 } });
    t.game.release(0, 0);
    t.run(1500);
    assert.deepEqual(t.game.state().enable, []);
    t.tap('A');
    assert.ok(t.log.includes('a'));
});

test('D updateStateData: reactCondition and a held ignoreReact zone stop the gaze', () => {
    const t = setup([click('A', 'a', { idle: 1 }), click('B', 'b', { reactCondition: { idleOn: [0] } }),
        click('C', 'c', { ignoreReact: true })]);
    assert.equal(t.game.ignoresGaze(), false);
    t.game.press('C', 0, 0);
    assert.equal(t.game.ignoresGaze(), true);
    t.game.release(500, 0);
    t.run(40);
    assert.equal(t.game.ignoresGaze(), false);
    t.tap('A');
    assert.equal(t.game.ignoresGaze(), true);
});

test('a hold zone that can also be dragged is offered as a hold while it can fire', () => {
    const t = setup([{ part: 'H', param: 'P', range: [0, 1], offsetY: 100, limitTime: 1,
        trigger: { type: 3, actionList: [{ action: 'a', time: 1 }] } }]);
    assert.equal(t.game.hint(t.game.zones[0]), 'hold');
});

// skins.json writes these flags as booleans where the game's table has 1
test('P EVENT_ACTION_APPLY: an idleFocus zone plays without locking the model', () => {
    const t = setup([click('A', 'a', { idleFocus: true }), click('B', 'b')]);
    t.tap('A');
    assert.equal(t.game.state().playing, false);
    t.run(300);
    t.tap('B');
    assert.deepEqual(t.log, ['a', 'b']);
});

test('D onEventCallback: targetFocus puts the parameter at its target at once', () => {
    const t = setup([click('A', 'a', { param: 'P', range: [0, 10], smooth: 1, trigger: { type: 2, action: 'a', target: 10, targetFocus: true } })]);
    t.game.press('A', 0, 0);
    t.game.release(0, 0);
    assert.equal(t.value('P'), 10);
});
