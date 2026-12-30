import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildScore, gapSteps, localHour } from '../public/score.js';

const album = JSON.parse(await readFile(new URL('../public/data/tracks.json', import.meta.url)));
const config = JSON.parse(await readFile(new URL('../scripts/tracks.config.json', import.meta.url)));
const at = (iso, x = {}) => ({ t: Date.parse(iso), add: 10, del: 0, files: 1, by: 'me', text: '', ...x });
const make = (...events) => ({ side: 'A', events });

test('every track gives a finite, ordered, deterministic score', () => {
  for (const t of album.tracks) {
    const s = buildScore(t, 330);
    assert.deepEqual(s, buildScore(t, 330));
    assert.equal(s.marks.length, t.events.length, t.title);
    assert.ok(s.duration >= 15 && s.duration < 240, `${t.title}: ${s.duration}s`);
    let last = 0;
    for (const n of s.notes) {
      assert.ok(n.step >= last && n.step < s.steps + 16, t.title); last = n.step;
      assert.ok(Number.isFinite(n.midi) && n.midi >= 0 && n.midi < 110);
    }
  }
});
test('longer gaps never get shorter', () => {
  let last = 0;
  for (let m = 1; m < 5000; m += 7) { const g = gapSteps(m * 60000); assert.ok(g >= last); last = g; }
});
test('hours use the local offset', () => assert.equal(localHour(Date.parse('2026-10-20T20:30:00Z'), 330), 2));
test('afternoon sounds higher than night, night is minor', () => {
  const day = buildScore(make(at('2026-05-01T08:30:00Z')), 330), night = buildScore(make(at('2026-05-01T20:30:00Z')), 330);
  assert.equal(night.minor, true); assert.equal(day.minor, false);
  const lead = (s) => s.notes.find((n) => n.voice === 'me').midi;
  assert.ok(lead(day) > lead(night));
});
test('deletions fall and additions rise', () => {
  const lead = (x) => buildScore(make(at('2026-05-01T08:30:00Z', x)), 330).notes.filter((n) => n.voice === 'me').map((n) => n.midi);
  const up = lead({ add: 500 }), down = lead({ add: 0, del: 500 });
  assert.ok(up[1] > up[0]); assert.ok(down[1] < down[0]);
});
test('private projects export no commit messages, and no folder or author names leak', () => {
  for (const c of config.tracks.filter((t) => t.messages === false))
    assert.ok(album.tracks.find((t) => t.id === c.id).events.every((e) => e.text === null), c.title);
  for (const t of album.tracks) assert.ok(!('folder' in t) && !('authors' in t));
});
