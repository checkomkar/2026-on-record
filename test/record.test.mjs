import { Record } from '../public/record.js'; import test from 'node:test'; import assert from 'node:assert/strict';
test('clicking a groove finds the moment drawn there', () => {
  const r = Object.create(Record.prototype);
  Object.assign(r, { resize() {}, canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 2, height: 2 }) }, turn: 1.234 });
  r.load([28, 115, 66, 20].map((duration) => ({ score: { duration } })), {});
  for (let k = 0; k < 4; k++) for (const p of [0.02, 0.3, 0.71, 0.97]) {
    const time = p * r.tracks[k].score.duration, s = r.at(k, time), a = s.a + r.turn;
    const h = r.hit(1 + s.r * Math.cos(a), 1 + s.r * Math.sin(a));
    assert.equal(h.k, k); assert.ok(Math.abs(h.time - time) < 0.01);
  }
  assert.equal(r.hit(1, 1), null);
});
