#!/usr/bin/env node
// Writes the README title: "cctop" set in monospace, "cc" in gray so the htop in it shows.
//
// node wordmark.mjs --theme dark|light -o out.svg
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: { out: { type: 'string', short: 'o' }, theme: { type: 'string', default: 'dark' } },
});
const t = {
  dark: { ink: '#e6edf3', muted: '#6e7681', cursor: '#3fb950' },
  light: { ink: '#1f2328', muted: '#8c959f', cursor: '#1a7f37' },
}[o.theme];

const MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const SIZE = 52, CELL = SIZE * 0.6, W = Math.ceil(CELL * 6), H = 64, BASE = 48;
// One cell per letter via textLength, so the split and the cursor line up in any monospace font.
const letters = (text, col, fill) =>
  `<text x="${col * CELL}" y="${BASE}" textLength="${text.length * CELL}" lengthAdjust="spacingAndGlyphs" fill="${fill}">${text}</text>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${MONO}' font-size="${SIZE}" font-weight="700">
${letters('cc', 0, t.muted)}
${letters('top', 2, t.ink)}
<rect x="${5 * CELL + 4}" y="${BASE - SIZE * 0.72}" width="${CELL - 8}" height="${SIZE * 0.82}" fill="${t.cursor}"/>
</svg>
`;
writeFileSync(o.out, svg);
process.stderr.write(`${o.out}: ${W}x${H}\n`);
