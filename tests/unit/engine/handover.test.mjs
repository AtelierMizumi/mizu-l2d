// Unit tests for web/engine/handover.js: what a motion leaves behind when the
// next one starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../../web/engine/handover.js', import.meta.url), 'utf8'));
const { curvesOf, orderCurves, createHandover } = globalThis.window.MizuEngine;

const parts = (...ids) => ({ parts: new Set(ids), params: new Map() });
const params = (ends) => ({ parts: new Set(), params: new Map(Object.entries(ends)) });

function env() {
    const resets = [];
    const values = {};
    const handover = createHandover({
        resetPart: (id) => resets.push(id),
        readParam: (id) => values[id],
        writeParam: (id, v) => { values[id] = v; },
        easeMs: 300,
    });
    return { resets, values, handover };
}

test('curvesOf lists the parts a motion drives', () => {
    const data = { curveCount: 3, curves: [{ type: 1, id: 'ParamA' }, { type: 2, id: 'PartCoat' }, { type: 0, id: 'Opacity' }] };
    assert.deepEqual([...curvesOf(data).parts], ['PartCoat']);
    assert.deepEqual([...curvesOf(undefined).parts], []);
});

test('curvesOf gives the value each parameter curve ends on', () => {
    const p = (time, value) => ({ time, value });
    const data = {
        curveCount: 3,
        curves: [
            { type: 1, id: 'Line', baseSegmentIndex: 0, segmentCount: 2 },
            { type: 1, id: 'Bezier', baseSegmentIndex: 2, segmentCount: 1 },
            { type: 1, id: 'Flat', baseSegmentIndex: 3, segmentCount: 0 }, // a single key
        ],
        segments: [
            { segmentType: 0, basePointIndex: 0 }, { segmentType: 2, basePointIndex: 1 },
            { segmentType: 1, basePointIndex: 3 },
        ],
        points: [p(0, 0), p(1, 5), p(2, 7), p(0, 1), p(1, 2), p(2, 3), p(3, 9)],
    };
    assert.deepEqual([...curvesOf(data).params], [['Line', 7], ['Bezier', 9]]);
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

test('a cut motion: parameters nobody drives ease to where it would have ended', () => {
    const { handover, values } = env();
    handover.begin(params({ Arm: 0, Head: 5 }));
    Object.assign(values, { Arm: 10, Head: 2 });
    handover.begin(params({ Head: 1 }), { cut: true, now: 1000 }); // the head has a new owner
    handover.tick(1000);
    assert.deepEqual(values, { Arm: 10, Head: 2 }); // no jump
    handover.tick(1150);
    assert.ok(values.Arm > 0 && values.Arm < 10, `on its way: ${values.Arm}`);
    handover.tick(1300);
    assert.deepEqual(values, { Arm: 0, Head: 2 });
    values.Arm = 3;
    handover.tick(1400);
    assert.equal(values.Arm, 3); // finished: nothing is written any more
});

test('a motion that ended by itself leaves its parameters alone', () => {
    const { handover, values } = env();
    handover.begin(params({ Arm: 0 }));
    values.Arm = 10;
    handover.begin(params({}), { now: 1000 });
    handover.tick(1300);
    assert.equal(values.Arm, 10);
});

test('an easing parameter is let go when a motion that drives it starts, or on reset', () => {
    const { handover, values } = env();
    const cutArm = () => {
        handover.begin(params({ Arm: 0 }), { now: 0 });
        values.Arm = 10;
        handover.begin(params({}), { cut: true, now: 0 });
    };
    cutArm();
    handover.begin(params({ Arm: 4 }), { now: 100 });
    handover.tick(200);
    assert.equal(values.Arm, 10);
    cutArm();
    handover.reset();
    handover.tick(200);
    assert.equal(values.Arm, 10);
});
