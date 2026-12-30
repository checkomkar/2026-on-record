// The choices a producer can make. The score and synth read these; the Gemini step offers them as a schema.
export const LEADS = ['epiano', 'guitar', 'organ', 'flute', 'marimba', 'music_box'];
export const BEATS = {
  none: {},
  heartbeat: { kick: [0, 3], hat: [8] },
  boombap: { kick: [0, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  halftime: { kick: [0, 6], snare: [8], hat: [0, 4, 8, 12] },
  four: { kick: [0, 4, 8, 12], hat: [2, 6, 10, 14] },
  shaker: { kick: [0], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
};
export const CHORDS = { // semitones from the key, one per change: [minor key, major key]
  steady: [[0, -4, 5, -2], [0, -3, 5, -5]],
  wistful: [[0, 3, -4, -2], [0, 5, -3, -5]],
  restless: [[0, -2, -4, -2], [-3, 5, 0, -5]],
  hopeful: [[-4, -2, 0, 0], [0, -5, -3, 5]],
  still: [[0, 0, 5, 0], [0, 0, 5, 0]],
};
export const SPACES = { dry: 0.08, room: 0.28, hall: 0.5 };
export const TEMPO_LIMIT = 12;
// Words that belong to the data, not to a listener.
export const JARGON = /\d|epiano|music_box|boombap|halftime|saved minutes|10 ?pm|\bdata\b/i;
export const DEFAULT = { lead: 'epiano', beat: 'boombap', chords: 'steady', space: 'room', tempo: 0 };

// Returns a list of problems; an empty list means the arrangement is safe to play and grounded in the story.
export function problems(arrangement, tracks) {
  const out = [], list = Array.isArray(arrangement?.tracks) ? arrangement.tracks : [];
  if (typeof arrangement?.album_note !== 'string' || !arrangement.album_note.trim()) out.push('album_note is missing');
  else if (JARGON.test(arrangement.album_note)) out.push(`album_note: say it without numerals or option names (found "${arrangement.album_note.match(JARGON)[0]}")`);
  for (const t of tracks) {
    const found = list.filter((a) => a?.id === t.id);
    if (found.length !== 1) { out.push(`${t.id}: expected exactly one entry, got ${found.length}`); continue; }
    const a = found[0];
    if (!LEADS.includes(a.lead)) out.push(`${t.id}: unknown lead "${a.lead}"`);
    if (!Object.hasOwn(BEATS, a.beat)) out.push(`${t.id}: unknown beat "${a.beat}"`);
    if (!Object.hasOwn(CHORDS, a.chords)) out.push(`${t.id}: unknown chords "${a.chords}"`);
    if (!Object.hasOwn(SPACES, a.space)) out.push(`${t.id}: unknown space "${a.space}"`);
    if (!Number.isInteger(a.tempo) || Math.abs(a.tempo) > TEMPO_LIMIT) out.push(`${t.id}: tempo must be a whole number from -${TEMPO_LIMIT} to ${TEMPO_LIMIT}`);
    if (typeof a.quote !== 'string' || a.quote.trim().length < 6 || !t.story.includes(a.quote)) out.push(`${t.id}: quote must be copied exactly from the story`);
    if (typeof a.reason !== 'string' || !a.reason.trim() || a.reason.length > 220) out.push(`${t.id}: reason must be 1 to 220 characters`);
    else if (JARGON.test(a.reason)) out.push(`${t.id}: reason must read like a person talking, without numerals or option names (found "${a.reason.match(JARGON)[0]}")`);
  }
  for (const a of list) if (!tracks.some((t) => t.id === a?.id)) out.push(`unknown track "${a?.id}"`);
  if (new Set(list.map((a) => a?.lead)).size < Math.min(4, tracks.length)) out.push('use at least four different leads across the album');
  return out;
}
