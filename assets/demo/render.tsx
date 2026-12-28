// Renders a scripted cctop session to one .ansi file per scene, using cctop's own
// Screen component with a fixed clock, so every re-run gives the same frames.
//
// tsx render.tsx --dir <claude dir> --now <ISO> --out <dir> [--columns 100] [--rows 34]
//
// The take opens with the real start-up, played once: the screen cctop draws before any
// transcript is read, the partial result the scan reports once the period is covered, the
// finished Overview, and p switching it to 30 days. The loop that follows only presses keys
// that keep the period at 30 days, so its seam is a real key press too.
import React from 'react';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { renderToString } from 'ink';

const cctop = process.env.CCTOP ?? new URL('../..', import.meta.url).pathname;
const src = (path: string) => import(join(cctop, 'src', path));

const { values: o } = parseArgs({
  options: {
    dir: { type: 'string' },
    now: { type: 'string' },
    out: { type: 'string' },
    columns: { type: 'string', default: '100' },
    rows: { type: 'string', default: '34' },
  },
});
if (!o.dir || !o.now || !o.out) throw new Error('usage: render.tsx --dir <dir> --now <ISO> --out <dir>');

type Scene = { key: string; label: string; hold: number; once?: boolean; view?: Record<string, unknown> };

const STARTUP = [0.8, 0.7];
const month = { period: '30d' };
const KEYS: Scene[] = [
  { key: '1', label: 'Overview', hold: 2.6, once: true },
  { key: 'p', label: 'period', hold: 3.0, once: true, view: month },
  { key: '2', label: 'Skills', hold: 2.4, view: { ...month, tab: 'skills' } },
  { key: 's', label: 'sort', hold: 2.6, view: { ...month, tab: 'skills', skillSort: 'tokens' } },
  { key: '3', label: 'History', hold: 2.2, view: { ...month, tab: 'history' } },
  { key: 'PgDn', label: 'older days', hold: 2.6, view: { ...month, tab: 'history', historyOffset: 10 } },
  { key: '1', label: 'Overview', hold: 3.2, view: month },
];
// The strip lists each key once; a scene lights the first entry with its key.
const strip = KEYS.filter((k, i) => KEYS.findIndex((o) => o.key === k.key) === i).map(({ key, label }) => ({ key, label }));
// The 30-day Overview the loop returns to is the static bottom layer: what viewers with reduced motion see.
const POSTER = STARTUP.length + KEYS.length - 1;

const { buildOverview, horizon, historyStart, periodStart } = await src('overview.ts');
const { readClaudeState } = await src('sources/claudeJson.ts');
const { TranscriptStore } = await src('sources/transcripts.ts');
const { DEFAULT_VIEW, Screen } = await src('ui/Screen.tsx');

const start = Date.parse(o.now);
const columns = Number(o.columns);
const rows = Number(o.rows);
const version = JSON.parse(readFileSync(join(cctop, 'package.json'), 'utf8')).version;
const root = join(o.dir, 'projects');

async function transcripts(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile() && e.name.endsWith('.jsonl')).map((e) => join(e.parentPath, e.name));
}
const mtimes = (await transcripts(root)).map((path) => statSync(path).mtimeMs);

// No cache, so every file counts as work, as on a first start.
const store = new TranscriptStore(root, {});
const partials: { data: unknown; done: number }[] = [];
let total = 0;
const data = await store.refresh({
  since: horizon(start),
  partialAt: [historyStart(start), periodStart(start)],
  onProgress: (p: { total: number }) => (total = p.total),
  // A partial covers every file modified after `knownAfter`, which is how many the scan has read.
  onPartial: (partial: { knownAfter: number }) =>
    partials.push({ data: partial, done: mtimes.filter((t) => t > partial.knownAfter).length }),
});
const state = await readClaudeState(join(o.dir, '.claude.json'));
if (partials.length !== 2) throw new Error(`expected 2 partial results, got ${partials.length}`);

const frames: { overview: unknown; status: object; view: object; now: number }[] = [];
// One clock for the whole take: over 17 seconds a moving one only makes reset times flicker.
const now = start;
const scanning = (done: number) => ({ version, interval: 60, refreshedAt: null, refreshing: true, progress: { done, total } });

// Both partials hold the whole week, so only the later one is shown.
[null, partials[1]].forEach((p) => {
  frames.push({ overview: p && buildOverview(p.data, state, DEFAULT_VIEW.period, now), status: scanning(p?.done ?? 0), view: DEFAULT_VIEW, now });
});
for (const scene of KEYS) {
  const view = { ...DEFAULT_VIEW, ...scene.view };
  const status = { version, interval: 60, refreshedAt: now, refreshing: false, progress: null };
  frames.push({ overview: buildOverview(data, state, view.period, now), status, view, now });
}

mkdirSync(o.out, { recursive: true });
frames.forEach(({ overview, status, view, now }, i) => {
  const frame = renderToString(
    <Screen overview={overview} state={state} now={now} status={status} columns={columns} rows={rows} view={view} />,
    { columns },
  );
  writeFileSync(join(o.out, `${String(i).padStart(2, '0')}.ansi`), `${frame}\n`);
});
const scenes = [
  ...STARTUP.map((hold) => ({ hold, lit: -1, once: true })),
  // Nothing was pressed yet when the first Overview appears.
  ...KEYS.map(({ key, hold, once }, i) => ({ hold, lit: i ? strip.findIndex((k) => k.key === key) : -1, once: !!once })),
];
writeFileSync(join(o.out, 'scenes.json'), JSON.stringify({ poster: POSTER, strip, scenes }));
process.stderr.write(`${frames.length} scenes, ${scenes.reduce((t, s) => t + s.hold, 0).toFixed(1)} s, ${columns}x${rows} -> ${o.out}\n`);
