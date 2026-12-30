import { buildScore, localHour } from './score.js';
import { Synth } from './synth.js';
import { Record } from './record.js';

const $ = (id) => document.getElementById(id);
const NAMES = { epiano: 'electric piano', guitar: 'guitar', organ: 'organ', flute: 'flute', marimba: 'marimba', music_box: 'a music box' };
const still = matchMedia('(prefers-reduced-motion: reduce)');
const colors = { field: '#f0ac1b', ink: '#3f0d1c', vinyl: '#25101f', groove: '#5a3550', mark: '#ffd98a', second: '#8fd3e0', label: '#b9e0e6', arm: '#fffdf8' };
const synth = new Synth(), record = new Record($('record'));
let album, arranged = { tracks: {} }, tracks = [], side = 'A', k = 0, time = 0, playing = false, shown = null;

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const local = (t) => new Date(t + album.utcOffsetMinutes * 60000);
const date = (t, o) => local(t).toLocaleString('en-GB', { timeZone: 'UTC', ...o });
const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

// Only use an arrangement whose quote is still in the story, so an edited story never keeps an old reason.
const arrangementOf = (t) => { const a = arranged.tracks[t.id]; return a && t.story?.includes(a.quote) ? a : null; };
const rescore = () => album.tracks.forEach((t) => { t.score = buildScore(t, album.utcOffsetMinutes, $('gemini').checked ? arrangementOf(t) : null); });

function setSide(next) {
  side = next; k = 0; time = 0;
  tracks = album.tracks.filter((t) => t.side === side);
  record.load(tracks, colors);
  $('flip').textContent = `Flip to side ${side === 'A' ? 'B' : 'A'}`;
  $('tracks').replaceChildren(...tracks.map((t, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    for (const [cls, text] of [['no', side + (i + 1)], ['name', t.title], ['length', clock(t.score.duration)]]) {
      const s = document.createElement('span'); s.className = cls; s.textContent = text; b.append(s);
    }
    b.onclick = () => go(i, 0, true); li.append(b); return li;
  }));
  showTrack();
}

function showTrack() {
  [...$('tracks').querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-current', String(i === k)));
  for (const n of document.querySelectorAll('.note')) n.classList.toggle('on', n.dataset.id === tracks[k].id);
  shown = null; showMoment();
}

const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };

function facts(t) {
  const ev = t.events, day = { day: 'numeric', month: 'long' };
  const first = date(ev[0].t, day), last = date(ev.at(-1).t, day);
  const what = t.side === 'A' ? plural(ev.length, 'commit') : 'Files last saved';
  return `${what} ${first === last ? `on ${first}` : `from ${first} to ${last}`}, ${Math.round(t.score.nightShare * 100)}% between 10 pm and 6 am.`;
}

// The back of the sleeve: every track's note, side by side.
function writeNotes() {
  const late = album.tracks.filter((t) => local(t.events[0].t).getUTCMonth() >= 8).length;
  $('year').textContent = `${late} of these ${album.tracks.length} tracks begin in September or later. ${album.closing}`;
  $('sides').replaceChildren(...['A', 'B'].map((s) => {
    const col = document.createElement('section');
    col.append(el('h3', s === 'A' ? 'Side A, committed' : 'Side B, never committed'));
    album.tracks.filter((t) => t.side === s).forEach((t, i) => {
      const note = el('article', '', 'note'); note.dataset.id = t.id;
      const title = el('button', `${s}${i + 1} ${t.title}`); title.setAttribute('aria-label', `Play ${t.title}`);
      title.onclick = () => { if (side !== s) { pause(); setSide(s); } go(i, 0, true); };
      const h = document.createElement('h4'); h.append(title);
      note.append(h, el('p', t.story, 'story'), el('p', `${t.about} ${facts(t)}${t.proud ? ' One of the three I am proudest of.' : ''}`, 'facts'));
      const a = arrangementOf(t);
      if (a) note.append(el('p', `Gemini heard “${a.quote}” and chose ${NAMES[a.lead]}. ${a.reason}`, 'heard'));
      if (t.link) { const a = el('a', `Visit ${t.link.text}`); a.href = t.link.url; note.append(a); }
      col.append(note);
    });
    return col;
  }));
}

function showMoment() {
  const t = tracks[k];
  let i = 0;
  while (i + 1 < t.score.marks.length && t.score.marks[i + 1].time <= time + 0.02) i++;
  if (i === shown) return;
  shown = i;
  const e = t.events[i];
  const size = side === 'A' ? `${plural(e.add, 'line')} added, ${e.del.toLocaleString('en')} removed` : plural(e.files, 'file');
  $('when').textContent = `${date(e.t, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true })}. ${size}${e.by === 'claude' ? ', by Claude' : ''}.`;
  $('lyric').textContent = e.text ?? "This commit isn't public, so its message stays off the record.";
}

async function go(track, at, play) {
  k = track; time = at;
  showTrack();
  if (play) {
    playing = true; $('play').textContent = 'Pause';
    await synth.start();
    if (playing && k === track) synth.play(tracks[k].score, time, side === 'B');
  }
}

function pause() { playing = false; synth.stop(); $('play').textContent = 'Play'; }

function frame() {
  if (playing && synth.score) {
    time = Math.max(0, synth.position);
    if (time >= tracks[k].score.duration) {
      if (k + 1 < tracks.length) go(k + 1, 0, true);
      else { pause(); go(0, 0, false); }
    }
  }
  showMoment();
  if (document.activeElement !== $('seek') || playing) $('seek').value = Math.round((time / tracks[k].score.duration) * 1000);
  $('seek').setAttribute('aria-valuetext', `${clock(time)} of ${clock(tracks[k].score.duration)}`);
  record.draw(k, time, still.matches);
  requestAnimationFrame(frame);
}

$('gemini').onchange = () => {
  const was = playing, track = k, part = time / tracks[k].score.duration;
  pause(); rescore(); setSide(side); go(track, part * tracks[track].score.duration, was);
};
$('play').onclick = () => (playing ? pause() : go(k, time, true));
$('flip').onclick = () => { const was = playing; pause(); setSide(side === 'A' ? 'B' : 'A'); if (was) go(0, 0, true); };
$('seek').oninput = (e) => go(k, Math.min(0.999, e.target.value / 1000) * tracks[k].score.duration, playing);
$('record').onclick = (e) => { const h = record.hit(e.clientX, e.clientY); if (h) go(h.k, h.time, true); };

try {
  const res = await fetch('data/tracks.json');
  if (!res.ok) throw new Error(res.status);
  album = await res.json();
  // The record still plays without Gemini, in its default arrangement.
  arranged = await fetch('data/arrangements.json').then((r) => (r.ok ? r.json() : arranged)).catch(() => arranged);
  if (album.tracks.some(arrangementOf)) {
    for (const id of ['mix', 'gem-dt', 'gem-dd', 'album-note']) $(id).hidden = false;
    $('album-note').textContent = arranged.album_note;
  }
  rescore();
  writeNotes();
  setSide('A');
  for (const id of ['play', 'flip', 'seek']) $(id).disabled = false;
  new ResizeObserver(() => record.resize()).observe($('record'));
  Promise.all([document.fonts.load('40px Shrikhand'), document.fonts.load('500 16px Mukta')]).then(() => record.resize());
  requestAnimationFrame(frame);
} catch (err) {
  console.error(err);
  $('lyric').textContent = 'The track data did not load. Run "npm run extract", then reload this page.';
}
