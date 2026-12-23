// Unit tests for web/engine/hit.js: exact hits on drawable meshes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

globalThis.window = globalThis;
vm.runInThisContext(readFileSync(new URL('../../../web/engine/hit.js', import.meta.url), 'utf8'));
const { pointInMesh, pickZone } = globalThis.window.MizuEngine;

const PAD = 12;
const TRIANGLE = { vertices: [0, 0, 100, 0, 0, 100], indices: [0, 1, 2] };
// a square standing on its corner: its box is 0..100 but the corners are empty
const DIAMOND = { vertices: [50, 0, 100, 50, 50, 100, 0, 50], indices: [0, 1, 2, 0, 2, 3] };
const square = (x, y, size) => ({
    vertices: [x, y, x + size, y, x + size, y + size, x, y + size], indices: [0, 1, 2, 0, 2, 3],
});
const candidate = (zone, mesh, order, ready) => ({ zone, order, ready, ...mesh });

test('pointInMesh: inside and outside a triangle, whichever way it is wound', () => {
    const flipped = { vertices: TRIANGLE.vertices, indices: [0, 2, 1] };
    for (const m of [TRIANGLE, flipped]) {
        assert.equal(pointInMesh(20, 20, m.vertices, m.indices), true);
        assert.equal(pointInMesh(80, 80, m.vertices, m.indices), false);
        assert.equal(pointInMesh(0, 50, m.vertices, m.indices), true); // on an edge
    }
});

test('the empty corner of a rotated quad box is a miss', () => {
    assert.equal(pointInMesh(50, 50, DIAMOND.vertices, DIAMOND.indices), true);
    assert.equal(pointInMesh(8, 8, DIAMOND.vertices, DIAMOND.indices), false);
    assert.equal(pickZone(8, 8, [candidate('diamond', DIAMOND, 1)], PAD), null);
});

test('two overlapping zones: the one drawn on top wins, whatever its size or place in the list', () => {
    const big = candidate('big', square(0, 0, 100), 7);
    const small = candidate('small', square(40, 40, 20), 3);
    assert.equal(pickZone(50, 50, [big, small], PAD), 'big');
    assert.equal(pickZone(50, 50, [small, big], PAD), 'big');
    assert.equal(pickZone(50, 50, [{ ...big, order: 1 }, small], PAD), 'small');
});

test('a miss within the pad takes the nearest zone, beyond it nothing', () => {
    const left = candidate('left', square(0, 0, 100), 1);
    const right = candidate('right', square(120, 0, 100), 9);
    assert.equal(pickZone(50, -12, [left], PAD), 'left');
    assert.equal(pickZone(50, -12.5, [left], PAD), null);
    assert.equal(pickZone(108, 50, [left, right], PAD), 'left'); // 8 away against 12
    assert.equal(pickZone(114, 50, [left, right], PAD), 'right');
});

test('a direct hit beats a nearer-to-the-top zone that is only within the pad', () => {
    const hit = candidate('hit', square(0, 0, 100), 1);
    const beside = candidate('beside', square(105, 0, 100), 9);
    assert.equal(pickZone(98, 50, [hit, beside], PAD), 'hit');
});

test('several zones on one mesh: the one that can answer now wins', () => {
    const mesh = square(0, 0, 100);
    const list = [candidate('gated', mesh, 4, false), candidate('ready', mesh, 4, true)];
    assert.equal(pickZone(50, 50, list, PAD), 'ready');
    assert.equal(pickZone(50, -5, list, PAD), 'ready');
    assert.equal(pickZone(50, 50, [list[0]], PAD), 'gated');
});

test('no candidates and empty meshes are misses', () => {
    assert.equal(pickZone(0, 0, [], PAD), null);
    assert.equal(pickZone(0, 0, [candidate('empty', { vertices: [], indices: [] }, 1)], PAD), null);
});
