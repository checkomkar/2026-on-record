// Usage: npm run produce            (needs GEMINI_API_KEY in .env)
//        npm run produce -- --show  (print what would be sent, and send nothing)
import { readFile, writeFile } from 'node:fs/promises';
import { brief, produce } from './gemini.mjs';

const data = new URL('../public/data/', import.meta.url);
const album = JSON.parse(await readFile(new URL('tracks.json', data), 'utf8'));
if (process.argv.includes('--show')) {
  console.log(JSON.stringify(brief(album), null, 2));
} else {
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || 'gemini-helium';
  if (!key) {
    console.error('No key found. Copy .env.example to .env, paste your key after GEMINI_API_KEY=, and run this again.');
    process.exitCode = 1;
  } else {
    try {
      console.log(`Asking ${model} to produce ${album.tracks.length} tracks. This can take a minute.`);
      const result = await produce(album, { key, model });
      await writeFile(new URL('arrangements.json', data), JSON.stringify(result, null, 2) + '\n');
      for (const [id, a] of Object.entries(result.tracks)) console.log(`${id.padEnd(14)} ${a.lead}, ${a.beat}, ${a.chords}, ${a.space}, ${a.tempo >= 0 ? '+' : ''}${a.tempo} bpm`);
      console.log('Saved. Reload the page to hear it.');
    } catch (err) {
      console.error(`${err.message}\nNothing was saved; the page keeps its current arrangement.`);
      process.exitCode = 1;
    }
  }
}
