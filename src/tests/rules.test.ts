import test from 'node:test';
import assert from 'node:assert/strict';
import { runAll } from './scenarios.ts';

const results = runAll(Date.now());

for (const r of results) {
  test(r.name, () => {
    assert.equal(r.pass, true, r.detail);
  });
}
