# 2026, on record

My 2026 side projects as a playable vinyl record. Each commit is a phrase of music, and Gemini decides how the band plays it.

Made for the [DEV New Year Challenge](https://dev.to/challenges/new-year-2026-12-30).

- **Side A, committed:** eight projects, scored from 235 git commits.
- **Side B, never committed:** seven projects I never committed, scored from the time each file was last saved.

There are no dependencies and no audio files. The browser plays every sound with the Web Audio API.

## Run it

You need Node.js 22 or later, and Python 3 for the local server.

```
npm run dev     # then open http://localhost:4826
npm test
```

The data is included, so the site works straight away with no API key. Any static host can serve the `public` folder.

## How activity becomes music

The rules are fixed and use no randomness, so the same history always gives the same score.

| In the history | In the music |
| :-- | :-- |
| A commit | A phrase of one to eight notes |
| Lines changed | More notes, played harder |
| Mostly additions or mostly deletions | The phrase rises or falls |
| Time of day | Pitch: high at 2 pm, low at 2 am |
| At least half the activity between 10 pm and 6 am | A minor key |
| Commits close together | A faster tempo |
| A gap of eight hours or more | The drums drop out |
| A commit by Claude | A second instrument |

Long gaps are squeezed, so a year fits into about eight and a half minutes.

## What Gemini does

`npm run produce` sends each project's description, my own words about it and some plain facts, such as when the work happened, to the Gemini API. Gemini picks the lead instrument, beat, chords, echo and tempo from a fixed list, and gives a reason.

Before anything is saved, the code checks that:

- every choice quotes a phrase found word for word in my notes
- every option is one the synth can play
- the reasons contain no digits or internal option names

Answers that fail go back to Gemini with the problems listed, up to three tries in all. Gemini can't change which notes play or their place in the bar. The page has a switch to turn its arrangement off.

## Make your own

1. Edit `scripts/tracks.config.json`: your projects, the author names you commit under, and a `story` for each.
2. Run `npm run extract -- <folder that holds your projects>`.
3. Copy `.env.example` to `.env` and add a [Gemini API key](https://aistudio.google.com/api-keys).
4. Run `npm run produce -- --show` to see what will be sent, then `npm run produce` to send it.

Commit messages appear on the page unless a project has `"messages": false` or the commit hasn't been pushed. File names from side B projects also appear. Neither is sent to Gemini. On the API's free tier, Google may use what you send to improve its products.

## Where things are

| File | What it does |
| :-- | :-- |
| `scripts/extract.mjs` | Reads git history and file times into `public/data/tracks.json` |
| `scripts/gemini.mjs` | The prompt, the schema and the checks on Gemini's answer |
| `public/score.js` | Turns activity into notes |
| `public/arrange.js` | The instruments, beats and chords Gemini can choose from |
| `public/synth.js` | Plays the notes |
| `public/record.js` | Draws the grooves and finds the moment under a click |

Built with [Claude Code](https://claude.com/claude-code).
