// Runs the Python unit tests (test_*.py beside this file) with the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('python unit tests', () => {
    const r = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', fileURLToPath(new URL('.', import.meta.url))],
        { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
});
