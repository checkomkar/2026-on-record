// Reads git history (side A) and file edit times (side B) into public/data/tracks.json.
// Usage: node scripts/extract.mjs [projects folder]   (default: the parent of this repo)
import { execFile } from 'node:child_process';
import { readdir, stat, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] ?? join(here, '..', '..'));
const config = JSON.parse(await readFile(join(here, 'tracks.config.json'), 'utf8'));
const from = Date.UTC(config.year, 0, 1) - config.utcOffsetMinutes * 60000;
const to = Date.UTC(config.year + 1, 0, 1) - config.utcOffsetMinutes * 60000;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'venv', '.venv', 'env', '__pycache__', 'site-packages', '.gradle', '.idea', '.kotlin']);
const SOURCE = new Set(['.py', '.js', '.jsx', '.ts', '.tsx', '.css', '.html', '.kt', '.kts', '.cpp', '.h', '.md', '.ps1', '.xml', '.glsl']);

async function commits(track) {
  const git = ['-C', join(root, track.folder)], limit = { maxBuffer: 1 << 28 };
  // A message is only shown if its commit is already on a remote. Named refs leave stashes out.
  const local = await run('git', [...git, 'rev-list', '--branches', '--tags', '--not', '--remotes'], limit);
  const unpushed = new Set(local.stdout.split('\n'));
  const { stdout } = await run('git', [...git, 'log', '--branches', '--remotes', '--tags', '--no-merges',
    '--numstat', '--format=%x1e%H%x1f%at%x1f%an%x1f%s'], limit);
  const seen = new Set();
  const out = [];
  for (const record of stdout.split('\x1e').slice(1)) {
    const [head, ...stats] = record.split('\n');
    const [hash, at, author, subject] = head.split('\x1f');
    const t = Number(at) * 1000;
    if (t < from || t >= to || !track.authors.includes(author)) continue;
    const key = `${at}|${subject}`; // a rebased copy keeps its author time and subject
    if (seen.has(key)) continue;
    seen.add(key);
    let add = 0, del = 0, files = 0;
    for (const line of stats) {
      const m = line.match(/^(\d+|-)\t(\d+|-)\t/);
      if (!m) continue;
      files++; add += Number(m[1]) || 0; del += Number(m[2]) || 0;
    }
    out.push({ t, add, del, files, by: author === 'Claude' ? 'claude' : 'me', text: track.messages && !unpushed.has(hash) ? subject : null });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function edits(track) {
  const minutes = new Map();
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    await Promise.all(entries.map(async (e) => {
      const path = join(dir, e.name);
      if (e.isDirectory()) return SKIP.has(e.name) ? undefined : walk(path);
      if (!e.isFile() || !SOURCE.has(extname(e.name))) return;
      const t = (await stat(path)).mtimeMs;
      if (t < from || t >= to) return;
      const minute = Math.floor(t / 60000) * 60000;
      if (!minutes.has(minute)) minutes.set(minute, []);
      minutes.get(minute).push(e.name);
    }));
  }
  await walk(join(root, track.folder));
  return [...minutes].sort((a, b) => a[0] - b[0]).map(([t, names]) => {
    names.sort();
    return { t, add: 0, del: 0, files: names.length, by: 'me',
      text: names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more` };
  });
}

const tracks = await Promise.all(config.tracks.map(async ({ folder, authors, messages, ...track }) => {
  const full = { folder, authors, messages, ...track };
  const events = await (track.side === 'A' ? commits(full) : edits(full));
  if (!events.length) throw new Error(`No ${config.year} activity found for "${track.title}" in ${folder}`);
  return { ...track, source: track.side === 'A' ? 'commits' : 'file edit times', events };
}));
await writeFile(join(here, '..', 'public', 'data', 'tracks.json'),
  JSON.stringify({ year: config.year, utcOffsetMinutes: config.utcOffsetMinutes, closing: config.closing, tracks }));
for (const t of tracks) console.log(t.side, t.title.padEnd(20), String(t.events.length).padStart(4), t.source);
