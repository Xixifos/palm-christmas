import assert from 'node:assert/strict';
import { createInferCadence, createQualityLadder } from './scene/quality.ts';

function pump(ladder: ReturnType<typeof createQualityLadder>, frameMs: number, frames: number) {
  let changed = 0;
  for (let i = 0; i < frames; i++) if (ladder.observe(frameMs)) changed += 1;
  return changed;
}

const steady = createQualityLadder();
pump(steady, 12, 400);
assert.equal(steady.profile().tier, 3, 'fast frames stay at full quality');
assert.equal(steady.profile().renderScale, 1);
assert.equal(steady.profile().bloomScale, 1);
assert.equal(steady.profile().particleScale, 1);

const hold = createQualityLadder();
pump(hold, 12, 80);
pump(hold, 20, 200);
assert.equal(hold.profile().tier, 3, 'a steady 50fps does not step the ladder');

const hitch = createQualityLadder();
pump(hitch, 12, 80);
hitch.observe(200);
hitch.observe(400);
assert.equal(hitch.profile().tier, 3, 'a single hitch is not sustained load');

const struggling = createQualityLadder();
pump(struggling, 12, 80);
pump(struggling, 40, 500);
assert.equal(struggling.profile().tier, 0, 'sustained slow frames reach the lowest tier');
assert.equal(struggling.profile().bloomScale, 0);
assert.ok(struggling.profile().renderScale < 1);
assert.ok(struggling.profile().particleScale < 1);

pump(struggling, 12, 800);
assert.equal(struggling.profile().tier, 3, 'fast frames restore full quality');
assert.equal(struggling.profile().renderScale, 1);

const bottom = createQualityLadder();
pump(bottom, 40, 800);
pump(bottom, 40, 200);
assert.equal(bottom.profile().tier, 0, 'the ladder does not step below the cheapest tier');

const cadence = createInferCadence();
for (let i = 0; i < 40; i++) cadence.noteFrame(12);
assert.equal(cadence.intervalMs, 0, 'cheap frames do not delay the next inference');
for (let i = 0; i < 40; i++) cadence.noteFrame(40);
assert.ok(cadence.intervalMs >= 80, 'slow frames open a gap between inferences');
for (let i = 0; i < 80; i++) cadence.noteFrame(12);
assert.equal(cadence.intervalMs, 0, 'the inference gap closes once frames are cheap');

cadence.setFloor(48);
for (let i = 0; i < 40; i++) cadence.noteFrame(12);
assert.equal(cadence.intervalMs, 48, 'a WebGL floor survives cheap frames');
cadence.setFloor(0);
for (let i = 0; i < 40; i++) cadence.noteFrame(12);
assert.equal(cadence.intervalMs, 0);

console.log('quality and inference cadence ok');
