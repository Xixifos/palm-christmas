import assert from 'node:assert/strict';
import { computeFeatures } from './features.ts';
import { scoreAll } from './poses.ts';
import { syntheticHand, SYNTHETIC_POSES } from './synthetic.ts';
import { GestureEngine } from './engine.ts';

function winner(name: keyof typeof SYNTHETIC_POSES) {
  const scores = scoreAll(computeFeatures(syntheticHand(0.5, 0.5, SYNTHETIC_POSES[name])));
  const best = (Object.entries(scores) as [string, number][]).sort((a, b) => b[1] - a[1])[0];
  return { best: best[0], scores };
}

const open = winner('open');
assert.equal(open.best, 'open', JSON.stringify(open));
assert.ok(open.scores.open >= 0.62, JSON.stringify(open));

const fist = winner('fist');
assert.equal(fist.best, 'fist', JSON.stringify(fist));
assert.ok(fist.scores.pinch < 0.45, JSON.stringify(fist));

const pinch = winner('pinch');
assert.equal(pinch.best, 'pinch', JSON.stringify(pinch));
assert.ok(pinch.scores.pinch >= 0.62, JSON.stringify(pinch));

const ok = winner('ok');
assert.equal(ok.best, 'pinch', JSON.stringify(ok));

const engine = new GestureEngine();
const openHand = syntheticHand(0.5, 0.5, SYNTHETIC_POSES.open);
const fistHand = syntheticHand(0.5, 0.5, SYNTHETIC_POSES.fist);
let pose: string | null = null;
for (let t = 0; t <= 320; t += 16) pose = engine.update([openHand], t).pose;
assert.equal(pose, 'open');

const flicker = engine.update([fistHand], 340).pose;
assert.equal(flicker, 'open');

for (let t = 360; t <= 1100; t += 16) pose = engine.update([fistHand], t).pose;
assert.equal(pose, 'fist');

assert.equal(engine.update([], 1200).pose, 'fist');
assert.equal(engine.update([], 1600).pose, null);

console.log('gesture tests ok');
console.log(JSON.stringify({ open, fist, pinch, ok }, null, 2));
