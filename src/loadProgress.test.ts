import assert from 'node:assert/strict';
import {
  INIT_STEPS,
  advanceLoadRatio,
  decideEntry,
  downloadWelcome,
  stageRatio,
} from './loadProgress.ts';

const script = stageRatio({ stage: 'script' });
const downloadStart = stageRatio({ stage: 'download', loaded: 0, total: 100 });
const downloadMid = stageRatio({ stage: 'download', loaded: 50, total: 100 });
const downloadEnd = stageRatio({ stage: 'download', loaded: 100, total: 100 });
const backend = stageRatio({ stage: 'init', backend: 'wasm', step: INIT_STEPS.backend });
const model = stageRatio({ stage: 'init', backend: 'wasm', step: INIT_STEPS.model });
const warm = stageRatio({ stage: 'init', backend: 'wasm', step: INIT_STEPS.warm });

const ordered = [script, downloadStart, downloadMid, downloadEnd, backend, model, warm];
for (let i = 1; i < ordered.length; i += 1) {
  assert.ok(ordered[i] > ordered[i - 1], `stage ${i} should advance (${ordered.join(' > ')})`);
}

assert.ok(warm < 1, 'warmup is not readiness');
assert.ok(advanceLoadRatio(0, 1, false) < 1, 'a stage jump cannot fill the bar');
assert.ok(advanceLoadRatio(0.99, 0.99, false) < 1);
assert.equal(advanceLoadRatio(0.5, 0.2, false), 0.5, 'progress does not move backward');
assert.equal(advanceLoadRatio(0.96, 1, true), 1, 'ready is the only completion');
assert.equal(stageRatio({ stage: 'download', loaded: 0, total: 0 }), downloadStart);
assert.equal(stageRatio({ stage: 'download', loaded: 10, total: 0 }), downloadStart);

assert.equal(decideEntry({ ready: false, phase: 'loading' }), 'wait');
assert.equal(decideEntry({ ready: false, phase: 'error' }), 'retry');
assert.equal(decideEntry({ ready: false, phase: 'ready' }), 'wait');
assert.equal(decideEntry({ ready: true, phase: 'ready' }), 'enter');
assert.equal(decideEntry({ ready: true, phase: 'loading' }), 'enter');

assert.equal(downloadWelcome(1048576, 2 * 1048576), '正在下载手势模型（1.0/2.0 MB）');
assert.equal(downloadWelcome(0, 0).includes('%'), false);

console.log('load progress gate ok');
