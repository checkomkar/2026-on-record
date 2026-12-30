// Turns a project's activity into a score. No randomness: the same history always gives the same music.
import { BEATS, CHORDS, SPACES, DEFAULT } from './arrange.js';

export const STEPS_PER_BAR = 16;
const MINOR = [0, 3, 5, 7, 10], MAJOR = [0, 2, 4, 7, 9];
const MINUTE = 60000;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const localHour = (t, offset) => (((t / MINUTE + offset) / 60) % 24 + 24) % 24;
const localDay = (t, offset) => Math.floor((t / MINUTE + offset) / 1440);
export const isNight = (h) => h >= 22 || h < 6;

// Real time between two events, squeezed into sixteenth-note steps.
export function gapSteps(ms) {
  const m = ms / MINUTE;
  if (m < 5) return 2;
  if (m < 15) return 3;
  if (m < 45) return 4;
  if (m < 120) return 6;
  if (m < 480) return 8;
  if (m < 1440) return 16;
  return 32;
}

export function buildScore(track, offset, arrangement) {
  const mix = { ...DEFAULT, ...arrangement };
  const ev = track.events;
  const hours = ev.map((e) => localHour(e.t, offset));
  const nightShare = hours.filter(isNight).length / ev.length;
  const minor = nightShare >= 0.5;
  const scale = minor ? MINOR : MAJOR;
  const root = 45 + (Math.round(hours.reduce((a, b) => a + b, 0) / ev.length) % 12);

  const gaps = ev.slice(1).map((e, i) => gapSteps(e.t - ev[i].t));
  const busy = gaps.filter((g) => g <= 4).length / Math.max(1, gaps.length);
  const bpm = Math.round(68 + busy * 28) + mix.tempo;

  // Short histories get more room, so five commits still make a tune.
  const raw = gaps.reduce((a, b) => a + b, 0) + 8;
  const stretch = clamp(Math.ceil(112 / raw), 1, 12);

  const pitch = (degree) => root + 12 + 12 * Math.floor(degree / 5) + scale[((degree % 5) + 5) % 5];
  const notes = [], marks = [], quiet = [];
  let step = 0;
  ev.forEach((e, i) => {
    const size = track.side === 'A' ? e.add + e.del : e.files * 30;
    const room = (gaps[i] ?? 8) * stretch;
    const spacing = stretch > 1 ? 2 : 1;
    const count = clamp(Math.min(Math.round(Math.log2(1 + size) / 1.6), Math.floor(room / spacing)), 1, 8);
    const high = Math.round(5 + 4 * Math.cos(((hours[i] - 14) / 24) * 2 * Math.PI)); // high at 2pm, low at 2am
    const direction = e.del > e.add ? -1 : 1;
    const vel = clamp(0.35 + Math.log10(1 + size) / 8, 0.35, 0.9);
    for (let n = 0; n < count; n++) {
      const turn = n % 4 === 3 ? 1 : n; // rises, then folds back
      notes.push({ step: step + n * spacing, midi: pitch(high + direction * turn), len: spacing * (n === count - 1 ? 4 : 1.6), vel: vel * (n ? 0.78 : 1), voice: e.by });
    }
    marks.push({ step, size: vel, i });
    if ((gaps[i] ?? 0) >= 16) quiet.push([step + count * spacing + 2, step + room]);
    step += room;
  });
  const steps = Math.ceil((step + 8) / STEPS_PER_BAR) * STEPS_PER_BAR;

  // The chord moves on with each new calendar day of work, and slowly within a long day.
  const changes = CHORDS[mix.chords][minor ? 0 : 1], beat = BEATS[mix.beat];
  let day = null, chord = -1, sinceChange = 0, m = 0;
  for (let s = 0; s < steps; s += STEPS_PER_BAR) {
    let changed = chord < 0;
    while (m < marks.length && marks[m].step < s + STEPS_PER_BAR) {
      const d = localDay(ev[m].t, offset);
      if (d !== day) { day = d; changed = true; }
      m++;
    }
    if (changed || ++sinceChange >= 2) { chord++; sinceChange = 0; }
    const shift = changes[chord % 4];
    const isMinorChord = minor ? shift === 0 || shift === 5 : shift === -3;
    const base = root + shift;
    for (const iv of [0, isMinorChord ? 3 : 4, 7, isMinorChord ? 10 : 11])
      notes.push({ step: s, midi: base + 12 + iv, len: 16, vel: 0.3, voice: 'pad' });
    const resting = quiet.some(([a, b]) => s >= a - 4 && s + 8 <= b);
    if (!resting) {
      notes.push({ step: s, midi: base - 12, len: 6, vel: 0.6, voice: 'bass' }, { step: s + 10, midi: base - 12, len: 4, vel: 0.45, voice: 'bass' });
      for (const k of beat.kick ?? []) notes.push({ step: s + k, midi: 0, len: 1, vel: mix.beat === 'four' ? 0.55 : 0.7, voice: 'kick' });
      for (const k of beat.snare ?? []) notes.push({ step: s + k, midi: 0, len: 1, vel: 0.4, voice: 'snare' });
      for (const k of beat.hat ?? []) notes.push({ step: s + k, midi: 0, len: 1, vel: (k % 4 ? 0.22 : 0.14) * (beat.hat.length > 8 ? 0.6 : 1), voice: 'hat' });
    }
  }
  notes.sort((a, b) => a.step - b.step);
  const stepSeconds = 60 / bpm / 4;
  return { lead: mix.lead, echo: SPACES[mix.space], bpm, minor, nightShare, steps, stepSeconds, duration: steps * stepSeconds, notes, marks: marks.map((k) => ({ ...k, time: k.step * stepSeconds })) };
}
