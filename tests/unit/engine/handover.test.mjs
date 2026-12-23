// Unit tests for web/engine/handover.js: what a motion leaves behind when the
// next one starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../../web/engine/handover.js', import.meta.url), 'utf8'));
const { curvesOf, orderCurves, createHandover } = globalThis.window.MizuEngine;

const parts = (...ids) => ({ parts: new Set(ids) });

function env() {
    const resets = [];
    return { resets, handover: createHandover({ resetPart: (id) => resets.push(id) }) };
}

test('curvesOf lists the parts a motion drives', () => {
    const data = { curveCount: 3, curves: [{ type: 1, id: 'ParamA' }, { type: 2, id: 'PartCoat' }, { type: 0, id: 'Opacity' }] };
    assert.deepEqual([...curvesOf(data).parts], ['PartCoat']);
    assert.deepEqual([...curvesOf(undefined).parts], []);
});

test('orderCurves puts parameters, then parts, in front of a model curve that cut them off', () => {
    // the runtime walks Model, Parameter, PartOpacity once and stops at the
    // first curve out of that order; the game's files are not sorted
    const c = (type, id) => ({ type, id });
    const list = [c(0, 'EyeBlink'), c(1, 'A'), c(2, 'P'), c(0, 'Opacity'), c(1, 'B'), c(2, 'Q')];
    // the parser leaves every curve in the array twice and counts them once
    const data = { curveCount: list.length, curves: [...list, ...list] };
    orderCurves(data);
    assert.deepEqual(data.curves.map(x => x.id), ['EyeBlink', 'A', 'B', 'P', 'Q', 'Opacity']);
    orderCurves(data); // once per start: must not move anything again
    assert.deepEqual(data.curves.map(x => x.id), ['EyeBlink', 'A', 'B', 'P', 'Q', 'Opacity']);
    orderCurves(undefined);
});

test('a part returns to its default when the next motion does not drive it', () => {
    const { handover, resets } = env();
    handover.begin(parts('PartCoat', 'PartHat'));
    assert.deepEqual(resets, []);
    handover.begin(parts('PartHat'));
    assert.deepEqual(resets, ['PartCoat']); // the hat now belongs to the new motion
    handover.begin(parts());
    assert.deepEqual(resets, ['PartCoat', 'PartHat']);
});

test('reset returns every driven part and forgets them', () => {
    const { handover, resets } = env();
    handover.begin(parts('PartCoat'));
    handover.reset();
    handover.begin(parts());
    assert.deepEqual(resets, ['PartCoat']);
});
