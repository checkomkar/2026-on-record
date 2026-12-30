// Asks Gemini to produce the album. Commits decide the notes; Gemini decides how they are played.
import { LEADS, BEATS, CHORDS, SPACES, TEMPO_LIMIT, problems } from '../public/arrange.js';
import { buildScore } from '../public/score.js';

const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const text = (description) => ({ type: 'string', description });
const pick = (options, description) => ({ type: 'string', enum: options, description });

export const schema = {
  type: 'object',
  properties: {
    album_note: text('One or two plain sentences on how the album moves from first track to last.'),
    tracks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: text('The track id, unchanged.'),
          quote: text("A short phrase copied character for character from this track's story: the words that led to these choices."),
          lead: pick(LEADS, 'Instrument that plays the commits.'),
          beat: pick(Object.keys(BEATS), 'none is silence, heartbeat is two soft kicks, halftime is slow and heavy, four is a steady dance pulse, shaker is light and busy.'),
          chords: pick(Object.keys(CHORDS), 'Feel of the harmony.'),
          space: pick(Object.keys(SPACES), 'How much echo surrounds the lead.'),
          tempo: { type: 'integer', description: `Beats per minute to add or remove, from -${TEMPO_LIMIT} to ${TEMPO_LIMIT}.` },
          reason: text('One plain sentence, under 200 characters, saying why this sound suits this story and data.'),
        },
        required: ['id', 'quote', 'lead', 'beat', 'chords', 'space', 'tempo', 'reason'],
      },
    },
  },
  required: ['album_note', 'tracks'],
};

const system = `You are the producer of a lofi album made from one developer's year. Each track is a project.
The notes, their timing and the key are fixed by real activity and are not yours to change. You choose how each track is played.
Read each story together with its numbers, and let them disagree when they do: a calm story with frantic hours is interesting.
Make neighbouring tracks sound different, and use at least four different leads across the album.
In reasons and in album_note, talk the way a producer talks to someone holding the sleeve: plain, short and concrete, about what they will hear and why.
The page already prints the dates and counts, so never repeat figures and never write numerals. Say electric piano, music box or hip-hop beat, not the option names. Do not mention files, minutes or percentages.
Check any claim about time of day against started and finished: only say overnight if the work ran through the night.
The album_note is about the listening journey and the person's year, not about statistics. Vary how the reasons begin.
Throughout, use only facts you were given, and never guess at feelings, people or events. Do not praise the developer.`;

const when = (t, offset) => new Date(t + offset * 60000).toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true });

// Only what the page already shows leaves this machine. Commit messages and file names are not sent.
export function brief(album) {
  return album.tracks.map((t) => {
    const s = buildScore(t, album.utcOffsetMinutes), hours = (t.events.at(-1).t - t.events[0].t) / 36e5;
    return {
      id: t.id, title: t.title, side: t.side === 'A' ? 'A, committed' : 'B, never committed', about: t.about, story: t.story,
      [t.side === 'A' ? 'commits' : 'minutes_with_saved_files']: t.events.length,
      commits_by_claude: t.events.filter((e) => e.by === 'claude').length,
      started: when(t.events[0].t, album.utcOffsetMinutes), finished: when(t.events.at(-1).t, album.utcOffsetMinutes),
      worked_over: hours < 1 ? 'under an hour' : hours < 48 ? `about ${Math.round(hours)} hours` : `about ${Math.round(hours / 24)} days`,
      late_night_share: s.nightShare === 1 ? 'all of it' : s.nightShare >= 0.6 ? 'most of it' : s.nightShare > 0.4 ? 'about half' : s.nightShare > 0 ? 'some of it' : 'none of it',
      key: s.minor ? 'minor' : 'major', bpm: s.bpm, seconds: Math.round(s.duration),
    };
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask({ key, model, input, fetch, pause }) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(URL_, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
      body: JSON.stringify({ model, store: false, system_instruction: system, input, response_format: { type: 'text', mime_type: 'application/json', schema } }),
      signal: AbortSignal.timeout(120000),
    });
    if (res.ok) {
      const body = await res.json();
      if (body.status && body.status !== 'completed') throw new Error(`Gemini stopped early (status: ${body.status}).`);
      const out = (body.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      if (!out) throw new Error('Gemini returned no text.');
      return out;
    }
    const problem = await res.json().catch(() => null); // errors arrive as an object or a one-item list
    const detail = [problem].flat()[0]?.error?.message ?? res.statusText;
    if (![429, 500, 503].includes(res.status) || attempt >= 3) throw new Error(`Gemini answered ${res.status}: ${detail}`);
    await pause(2000 * 2 ** attempt);
  }
}

export async function produce(album, { key, model, fetch = globalThis.fetch, pause = wait }) {
  const base = `Produce this album. Tracks in playing order:\n${JSON.stringify(brief(album), null, 1)}`;
  let input = base, wrong = [];
  for (let round = 0; round < 3; round++) {
    const out = await ask({ key, model, input, fetch, pause });
    let result = null;
    try { result = JSON.parse(out); wrong = problems(result, album.tracks); } catch { wrong = ['the answer was not valid JSON']; }
    if (!wrong.length) return { model, album_note: result.album_note, tracks: Object.fromEntries(result.tracks.map(({ id, ...a }) => [id, a])) };
    input = `${base}\n\nYour last answer was:\n${out}\n\nFix these problems and answer again in full:\n- ${wrong.join('\n- ')}`;
  }
  throw new Error(`Gemini's arrangement still had problems after three tries:\n- ${wrong.join('\n- ')}`);
}
