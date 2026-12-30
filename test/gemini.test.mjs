import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LEADS, BEATS, CHORDS, SPACES, DEFAULT, problems } from '../public/arrange.js';
import { buildScore } from '../public/score.js';
import { brief, produce } from '../scripts/gemini.mjs';

const album = JSON.parse(await readFile(new URL('../public/data/tracks.json', import.meta.url)));
const good = () => ({ album_note: 'Note.', tracks: album.tracks.map((t, i) => ({ id: t.id, quote: t.story.slice(0, 15), lead: LEADS[i % 6], beat: 'four', chords: 'hopeful', space: 'hall', tempo: -3, reason: 'Because.' })) });
const reply = (x) => new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x) }] }] }));
const run = (answers, calls = []) => produce(album, { key: 'k', model: 'm', pause: async () => {}, fetch: async (url, o) => { calls.push({ url, ...o, body: JSON.parse(o.body) }); return answers.shift()(); } });

test('a good answer is accepted in one request', async () => {
  const calls = [], r = await run([() => reply(good())], calls);
  assert.equal(calls.length, 1); assert.equal(Object.keys(r.tracks).length, album.tracks.length);
  assert.equal(calls[0].body.store, false); assert.ok(!calls[0].url.includes('k='));
});
test('an invented quote is sent back for correction', async () => {
  const bad = good(); bad.tracks[0].quote = 'words Omkar never said';
  const calls = []; await run([() => reply(bad), () => reply(good())], calls);
  assert.match(calls[1].body.input, /quote must be copied exactly/);
});
test('data jargon in a reason is sent back', async () => {
  const bad = good(); bad.tracks[2].reason = 'Built over 0.1 days on epiano.';
  const calls = []; await run([() => reply(bad), () => reply(good())], calls);
  assert.match(calls[1].body.input, /striktek: reason must read like a person/);
});
test('persistent bad answers fail, broken JSON included', async () => {
  await assert.rejects(run([() => reply('{'), () => reply('{'), () => reply('{}')]), /still had problems/);
});
test('busy errors retry; a rejected key does not', async () => {
  const err = (s) => () => new Response(JSON.stringify({ error: { message: 'no' } }), { status: s });
  await run([err(429), err(503), () => reply(good())]);
  const list = () => new Response(JSON.stringify([{ error: { message: 'API key not valid.' } }]), { status: 400 });
  await assert.rejects(run([list]), /400: API key not valid/);
  const calls = []; await assert.rejects(run([err(403)], calls), /403/); assert.equal(calls.length, 1);
});
test('no commit message or file name is sent', () => {
  const sent = JSON.stringify(brief(album));
  assert.ok(brief(album).every((b) => !('events' in b) && !('text' in b)));
  for (const t of album.tracks) for (const e of t.events) if (e.text?.length > 25) assert.ok(!sent.includes(e.text));
});
test('every option scores cleanly and never moves a commit', () => {
  const lead = (s) => s.notes.filter((n) => ['me', 'claude'].includes(n.voice)).map((n) => [n.step, n.midi]);
  for (const t of album.tracks) {
    const plain = buildScore(t, 330); assert.deepEqual(buildScore(t, 330, DEFAULT), plain);
    for (const beat in BEATS) for (const chords in CHORDS) for (const space in SPACES) {
      const s = buildScore(t, 330, { beat, chords, space, tempo: -12 });
      assert.deepEqual(lead(s), lead(plain)); assert.ok(s.notes.every((n) => Number.isFinite(n.midi)));
    }
  }
});
test('the saved arrangement, if there is one, is valid', async () => {
  const saved = JSON.parse(await readFile(new URL('../public/data/arrangements.json', import.meta.url)));
  if (Object.keys(saved.tracks).length) assert.deepEqual(problems({ ...saved, tracks: Object.entries(saved.tracks).map(([id, a]) => ({ id, ...a })) }, album.tracks), []);
});
