#!/usr/bin/env node
// ANSI (SGR, 16/256/24-bit color, bold, dim, italic, underline, inverse) -> SVG terminal image.
// Several inputs make one SVG that switches between them with pure CSS keyframes.
//
// node ansi2svg.mjs [options] <frame.ansi>... -o out.svg
//   --theme dark|light|<file.json>   colors (default dark)
//   --chrome / --no-chrome           macOS-style window frame (default on)
//   --title <text>                   title in the window bar
//   --font-size <px>                 default 14
//   --line-height <ratio>            default 1.3 (row height = font-size * ratio)
//   --cell <ratio>                   cell width / font-size, default 0.6
//   --padding <px>                   inner padding, default 18
//   --hold <s>                       seconds each frame shows (default 3); or --holds 4,3,3
//   --fade <s>                       cross-fade seconds (default 0.2; 0 = hard switch)
//   --at <s>                         freeze the animation at this time (for stills/posters)
//   --text-blocks                    draw block characters as text instead of rects
//   --cols <n> --rows <n>            crop/pad to this grid (default: widest/tallest frame)
//   --trim                           drop trailing blank rows
//   --scenes <file.json>             { poster, strip: [{ key, label }], scenes: [{ hold, lit, once }] }:
//                                    a scripted take. Scenes marked once (the start-up) play a single
//                                    time, the rest loop. The poster frame is the static bottom layer,
//                                    so it is what reduced motion and a CSS-less viewer see. A key strip
//                                    under the terminal lights the key that led to each frame.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: o, positionals: inputs } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    theme: { type: 'string', default: 'dark' },
    chrome: { type: 'boolean', default: true },
    'no-chrome': { type: 'boolean', default: false },
    title: { type: 'string', default: '' },
    'font-size': { type: 'string', default: '14' },
    'line-height': { type: 'string', default: '1.3' },
    cell: { type: 'string', default: '0.6' },
    padding: { type: 'string', default: '18' },
    hold: { type: 'string', default: '3' },
    holds: { type: 'string' },
    fade: { type: 'string', default: '0.2' },
    at: { type: 'string' },
    'text-blocks': { type: 'boolean', default: false },
    cols: { type: 'string' },
    rows: { type: 'string' },
    trim: { type: 'boolean', default: false },
    scenes: { type: 'string' },
  },
});
if (!inputs.length || !o.out) {
  process.stderr.write('usage: ansi2svg.mjs [options] <frame.ansi>... -o out.svg\n');
  process.exit(2);
}

const THEMES = {
  dark: {
    background: '#0d1117', foreground: '#e6edf3', accent: '#3fb950', chrome: '#161b22', border: '#30363d', title: '#8b949e',
    dots: ['#ff5f57', '#febc2e', '#28c840'],
    palette: ['#1b1f24', '#ff7b72', '#3fb950', '#d29922', '#58a6ff', '#bc8cff', '#39c5cf', '#b1bac4',
      '#6e7681', '#ffa198', '#56d364', '#e3b341', '#79c0ff', '#d2a8ff', '#56d4dd', '#ffffff'],
  },
  light: {
    background: '#ffffff', foreground: '#1f2328', accent: '#1a7f37', chrome: '#f6f8fa', border: '#d0d7de', title: '#656d76',
    dots: ['#ff5f57', '#febc2e', '#28c840'],
    palette: ['#24292f', '#cf222e', '#2da44e', '#9a6700', '#0969da', '#8250df', '#1f9aa5', '#6e7781',
      '#57606a', '#a40e26', '#1a7f37', '#7d4e00', '#218bff', '#a475f9', '#3192aa', '#8c959f'],
  },
};
const theme = THEMES[o.theme] ?? JSON.parse(readFileSync(o.theme, 'utf8'));

const FONT = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const fontSize = Number(o['font-size']);
const cellW = fontSize * Number(o.cell);
const cellH = Math.round(fontSize * Number(o['line-height']));
const pad = Number(o.padding);
const chrome = o.chrome && !o['no-chrome'];
const barH = chrome ? 36 : 0;
const r = (n) => Math.round(n * 100) / 100;

function color256(n) {
  if (n < 16) return theme.palette[n];
  if (n < 232) {
    const v = [0, 95, 135, 175, 215, 255];
    const i = n - 16;
    return rgb(v[Math.floor(i / 36)], v[Math.floor(i / 6) % 6], v[i % 6]);
  }
  const g = 8 + (n - 232) * 10;
  return rgb(g, g, g);
}
const rgb = (a, b, c) => `#${[a, b, c].map((x) => x.toString(16).padStart(2, '0')).join('')}`;

/** Parses ANSI text into rows of cells { ch, fg, bg, bold, dim, italic, underline }. */
function parse(text) {
  const rows = [[]];
  let s = { fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, inverse: false };
  const re = /\x1b\[([0-9;:]*)([A-Za-z])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b.|([\s\S])/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[3] !== undefined) {
      const ch = m[3];
      if (ch === '\n') rows.push([]);
      else if (ch === '\r') continue;
      else if (ch === '\t') for (let i = 0; i < 8 - (rows.at(-1).length % 8); i++) rows.at(-1).push(cell(' ', s));
      else rows.at(-1).push(cell(ch, s));
      continue;
    }
    if (m[2] !== 'm') continue; // cursor movement etc. is not part of a --print frame
    const p = (m[1] || '0').split(/[;:]/).map(Number);
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === 0) s = { fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, inverse: false };
      else if (c === 1) s = { ...s, bold: true };
      else if (c === 2) s = { ...s, dim: true };
      else if (c === 3) s = { ...s, italic: true };
      else if (c === 4) s = { ...s, underline: true };
      else if (c === 7) s = { ...s, inverse: true };
      else if (c === 22) s = { ...s, bold: false, dim: false };
      else if (c === 23) s = { ...s, italic: false };
      else if (c === 24) s = { ...s, underline: false };
      else if (c === 27) s = { ...s, inverse: false };
      else if (c >= 30 && c <= 37) s = { ...s, fg: theme.palette[c - 30] };
      else if (c >= 90 && c <= 97) s = { ...s, fg: theme.palette[c - 90 + 8] };
      else if (c >= 40 && c <= 47) s = { ...s, bg: theme.palette[c - 40] };
      else if (c >= 100 && c <= 107) s = { ...s, bg: theme.palette[c - 100 + 8] };
      else if (c === 39) s = { ...s, fg: null };
      else if (c === 49) s = { ...s, bg: null };
      else if (c === 38 || c === 48) {
        const key = c === 38 ? 'fg' : 'bg';
        if (p[i + 1] === 5) { s = { ...s, [key]: color256(p[i + 2]) }; i += 2; }
        else if (p[i + 1] === 2) { s = { ...s, [key]: rgb(p[i + 2], p[i + 3], p[i + 4]) }; i += 4; }
      }
    }
  }
  return rows;
}

function cell(ch, s) {
  let fg = s.fg ?? theme.foreground;
  let bg = s.bg;
  if (s.inverse) [fg, bg] = [bg ?? theme.background, fg];
  return { ch, fg, bg, bold: s.bold, dim: s.dim, italic: s.italic, underline: s.underline };
}

// Block elements drawn as rects so bars are seamless whatever font GitHub picks.
// [x0, y0, x1, y1] as fractions of the cell.
const BLOCKS = {
  '█': [0, 0, 1, 1], '▀': [0, 0, 1, 0.5], '▄': [0, 0.5, 1, 1], '▌': [0, 0, 0.5, 1], '▐': [0.5, 0, 1, 1],
  '▁': [0, 7 / 8, 1, 1], '▂': [0, 6 / 8, 1, 1], '▃': [0, 5 / 8, 1, 1], '▅': [0, 3 / 8, 1, 1],
  '▆': [0, 2 / 8, 1, 1], '▇': [0, 1 / 8, 1, 1], '▉': [0, 0, 7 / 8, 1], '▊': [0, 0, 6 / 8, 1],
  '▋': [0, 0, 5 / 8, 1], '▍': [0, 0, 3 / 8, 1], '▎': [0, 0, 2 / 8, 1], '▏': [0, 0, 1 / 8, 1],
  '▔': [0, 0, 1, 1 / 8], '▕': [7 / 8, 0, 1, 1],
};
// Light box-drawing lines as strokes through the cell centre: [left, right, up, down].
const BOX = {
  '─': [1, 1, 0, 0], '│': [0, 0, 1, 1], '┌': [0, 1, 0, 1], '┐': [1, 0, 0, 1], '└': [0, 1, 1, 0], '┘': [1, 0, 1, 0],
  '├': [0, 1, 1, 1], '┤': [1, 0, 1, 1], '┬': [1, 1, 0, 1], '┴': [1, 1, 1, 0], '┼': [1, 1, 1, 1],
  '╭': [0, 1, 0, 1], '╮': [1, 0, 0, 1], '╰': [0, 1, 1, 0], '╯': [1, 0, 1, 0],
};
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderFrame(rows, cols, nrows) {
  const out = [];
  const x = (c) => r(pad + c * cellW);
  const y = (row) => barH + pad + row * cellH;
  const line = Math.max(1, r(fontSize / 14));

  for (let ri = 0; ri < nrows; ri++) {
    const row = (rows[ri] ?? []).slice(0, cols);
    // Backgrounds, merged per run of one color.
    for (let c = 0; c < row.length; ) {
      const bg = row[c].bg;
      let e = c + 1;
      while (e < row.length && row[e].bg === bg) e++;
      if (bg) out.push(`<rect x="${x(c)}" y="${y(ri)}" width="${r((e - c) * cellW + 0.5)}" height="${cellH}" fill="${bg}"/>`);
      c = e;
    }
    // Blocks and box lines, merged per run of one char and color.
    for (let c = 0; c < row.length; ) {
      const { ch, fg } = row[c];
      const shape = !o['text-blocks'] && (BLOCKS[ch] || BOX[ch]);
      let e = c + 1;
      if (!shape) { c = e; continue; }
      while (e < row.length && row[e].ch === ch && row[e].fg === fg && row[e].dim === row[c].dim) e++;
      const op = row[c].dim ? ' opacity="0.6"' : '';
      if (BLOCKS[ch]) {
        const [x0, y0, x1, y1] = BLOCKS[ch];
        // Repeated partial-width blocks keep their gaps; full-width ones become one rect.
        const full = x0 === 0 && x1 === 1;
        const spans = full ? [[c, e]] : Array.from({ length: e - c }, (_, i) => [c + i, c + i + 1]);
        for (const [a, b] of spans) {
          const left = x(a) + (full ? 0 : x0 * cellW);
          const w = full ? (b - a) * cellW : (x1 - x0) * cellW;
          out.push(`<rect x="${r(left)}" y="${r(y(ri) + y0 * cellH)}" width="${r(w)}" height="${r((y1 - y0) * cellH)}" fill="${fg}"${op}/>`);
        }
      } else {
        for (let i = c; i < e; i++) {
          const [lf, rt, up, dn] = BOX[ch];
          const cx = x(i) + cellW / 2;
          const cy = y(ri) + cellH / 2;
          if (lf || rt) {
            // Neighbouring horizontals join into one segment.
            if (ch === '─' && i > c) continue;
            const x0 = lf ? x(i) : cx;
            const x1 = ch === '─' ? x(e) : rt ? x(i + 1) : cx;
            out.push(`<rect x="${r(x0)}" y="${r(cy - line / 2)}" width="${r(x1 - x0)}" height="${line}" fill="${fg}"${op}/>`);
          }
          if (up || dn) {
            const y0 = up ? y(ri) : cy;
            const y1 = dn ? y(ri) + cellH : cy;
            out.push(`<rect x="${r(cx - line / 2)}" y="${r(y0)}" width="${line}" height="${r(y1 - y0)}" fill="${fg}"${op}/>`);
          }
        }
      }
      c = e;
    }
    // Text: one tspan per run of equal style, pinned to its column and stretched to its exact width.
    const spans = [];
    for (let c = 0; c < row.length; ) {
      const a = row[c];
      const skip = (k) => row[k].ch === ' ' || (!o['text-blocks'] && (BLOCKS[row[k].ch] || BOX[row[k].ch]));
      if (skip(c)) { c++; continue; }
      let e = c + 1;
      while (e < row.length && !(skip(e) && (e + 1 >= row.length || skip(e + 1))) &&
        row[e].fg === a.fg && row[e].bold === a.bold && row[e].dim === a.dim && row[e].italic === a.italic && row[e].underline === a.underline) e++;
      const text = row.slice(c, e).map((k) => (!o['text-blocks'] && (BLOCKS[k.ch] || BOX[k.ch]) ? ' ' : k.ch)).join('');
      const attrs = [`x="${x(c)}"`, `textLength="${r((e - c) * cellW)}"`, `fill="${a.fg}"`];
      if (a.bold) attrs.push('font-weight="bold"');
      if (a.dim) attrs.push('opacity="0.6"');
      if (a.italic) attrs.push('font-style="italic"');
      if (a.underline) attrs.push('text-decoration="underline"');
      spans.push(`<tspan ${attrs.join(' ')}>${esc(text)}</tspan>`);
      c = e;
    }
    if (spans.length) {
      // Baseline at ~78% of the row keeps descenders inside it.
      out.push(`<text y="${r(y(ri) + cellH * 0.5 + fontSize * 0.36)}" lengthAdjust="spacingAndGlyphs">${spans.join('')}</text>`);
    }
  }
  return out.join('\n');
}

const frames = inputs.map((f) => parse(readFileSync(f, 'utf8').replace(/\n$/, '')));
if (o.trim) for (const f of frames) while (f.length > 1 && f.at(-1).every((c) => c.ch === ' ')) f.pop();
const cols = Number(o.cols) || Math.max(...frames.flatMap((f) => f.map((row) => row.length)));
const nrows = Number(o.rows) || Math.max(...frames.map((f) => f.length));
const plan = o.scenes ? JSON.parse(readFileSync(o.scenes, 'utf8')) : null;
const stripH = plan?.strip && chrome ? 46 : 0;
const width = Math.ceil(pad * 2 + cols * cellW);
const termBottom = Math.ceil(barH + pad * 2 + nrows * cellH);
const height = termBottom + stripH;

const parts = [];
parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family='${FONT}' font-size="${fontSize}" xml:space="preserve">`);
parts.push(`<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10" fill="${theme.background}" stroke="${theme.border}"/>`);
if (chrome) {
  parts.push(`<path d="M0.5 ${barH} V10.5 a10 10 0 0 1 10 -10 H${width - 10.5} a10 10 0 0 1 10 10 V${barH} Z" fill="${theme.chrome}"/>`);
  parts.push(`<line x1="0.5" y1="${barH}" x2="${width - 0.5}" y2="${barH}" stroke="${theme.border}"/>`);
  theme.dots.forEach((c, i) => parts.push(`<circle cx="${20 + i * 20}" cy="${barH / 2}" r="6" fill="${c}"/>`));
  if (o.title) parts.push(`<text x="${width / 2}" y="${barH / 2 + 4.5}" text-anchor="middle" font-size="13" fill="${theme.title}">${esc(o.title)}</text>`);
}

// The keys of the take in a bar under the terminal, like a screencast key overlay: a cap per
// key, then what it does. The key that led to the frame on screen is lit.
function strip(lit) {
  const fs = 13;
  const cw = fs * 0.6;
  const items = plan.strip.map(({ key, label }) => ({ key, label, cap: key.length * cw + 14, text: label.length * cw }));
  const gap = 8;
  const space = 26;
  const total = items.reduce((t, it) => t + it.cap + gap + it.text, 0) + space * (items.length - 1);
  const y = termBottom;
  const out = [
    `<path d="M0.5 ${y} H${width - 0.5} V${height - 10.5} a10 10 0 0 1 -10 10 H10.5 a10 10 0 0 1 -10 -10 Z" fill="${theme.chrome}"/>`,
    `<line x1="0.5" y1="${y}" x2="${width - 0.5}" y2="${y}" stroke="${theme.border}"/>`,
  ];
  let x = (width - total) / 2;
  const capY = y + (stripH - 24) / 2;
  const base = r(capY + 16.5);
  items.forEach((it, i) => {
    const on = i === lit;
    out.push(`<rect x="${r(x)}" y="${r(capY + 2)}" width="${r(it.cap)}" height="24" rx="4" fill="${on ? theme.accent : theme.border}"/>`);
    out.push(`<rect x="${r(x)}" y="${r(capY)}" width="${r(it.cap)}" height="24" rx="4" fill="${on ? theme.accent : theme.background}" stroke="${on ? theme.accent : theme.border}"/>`);
    out.push(`<text x="${r(x + 7)}" y="${base}" font-size="${fs}" font-weight="bold" textLength="${r(it.key.length * cw)}" lengthAdjust="spacingAndGlyphs" fill="${on ? theme.background : theme.foreground}">${esc(it.key)}</text>`);
    x += it.cap + gap;
    out.push(`<text x="${r(x)}" y="${base}" font-size="${fs}"${on ? ' font-weight="bold"' : ''} textLength="${r(it.text)}" lengthAdjust="spacingAndGlyphs" fill="${on ? theme.foreground : theme.title}">${esc(it.label)}</text>`);
    x += it.text + space;
  });
  return out.join('');
}

const layer = (i, cls) => {
  const out = [`<g${cls ? ` class="${cls}"` : ''}><rect x="1" y="${barH + 1}" width="${width - 2}" height="${termBottom - barH - 1}" fill="${theme.background}"/>`];
  out.push(renderFrame(frames[i], cols, nrows));
  if (stripH) out.push(strip(plan.scenes[i].lit ?? -1));
  out.push('</g>');
  return out.join('\n');
};
// Keyframes for a layer shown from `from` to `to` seconds of a `period`, cut hard at both ends.
// CSS merges keyframes with equal offsets (the later wins), so every step gets its own offset.
function keyframes(name, from, to, period) {
  const pct = (t) => (Math.min(Math.max(t, 0), period) / period) * 100;
  const steps = [...(from > 0 ? [[0, 0], [from, 0]] : []), [from, 1], [to, 1], [to, 0], [period, 0]];
  const k = [];
  let prev = -1;
  for (const [t, op] of steps) {
    const p = Math.max(pct(t), prev + 0.01);
    if (p > 100) break;
    k.push(`${r(p)}%{opacity:${op}}`);
    prev = p;
  }
  return `@keyframes ${name}{${k.join('')}}`;
}

if (frames.length === 1) {
  parts.push(renderFrame(frames[0], cols, nrows));
} else if (plan) {
  const { scenes, poster } = plan;
  const once = scenes.filter((sc) => sc.once);
  const intro = once.reduce((t, sc) => t + sc.hold, 0);
  const loop = scenes.filter((sc) => !sc.once).reduce((t, sc) => t + sc.hold, 0);
  const at = o.at !== undefined ? Number(o.at) : null;
  const timing = (delay) => (at === null ? `animation-delay:${r(delay)}s;` : `animation-delay:${r(delay - at)}s;animation-play-state:paused;`);
  // The poster sits at the bottom and never moves; the intro plays once over it, then the
  // other loop scenes take turns above it. Any instant no layer covers shows the poster.
  const css = [];
  const layers = [layer(poster)];
  let t = 0;
  let lt = 0;
  scenes.forEach((sc, i) => {
    if (sc.once) {
      css.push(keyframes(`f${i}`, t, t + sc.hold, intro + 0.01));
      css.push(`.f${i}{opacity:0;animation:f${i} ${r(intro + 0.01)}s linear 1 forwards;${timing(0)}}`);
      layers.push(layer(i, `f${i}`));
      t += sc.hold;
      return;
    }
    if (i !== poster) {
      css.push(keyframes(`f${i}`, lt, lt + sc.hold, loop));
      css.push(`.f${i}{opacity:0;animation:f${i} ${r(loop)}s linear infinite;${timing(intro)}}`);
      layers.push(layer(i, `f${i}`));
    }
    lt += sc.hold;
  });
  parts.push(`<style>${css.join('\n')}\n@media (prefers-reduced-motion: reduce){g[class^=f]{animation:none!important;opacity:0!important}}</style>`);
  parts.push(...layers);
} else {
  const holds = o.holds ? o.holds.split(',').map(Number) : frames.map(() => Number(o.hold));
  const fade = Number(o.fade);
  const total = holds.reduce((x, y) => x + y, 0);
  const pct = (t) => r((Math.min(Math.max(t, 0), total) / total) * 100);
  const at = o.at !== undefined ? `animation-delay:-${Number(o.at)}s;animation-play-state:paused;` : '';
  // Frame 0 is the bottom layer and never moves. Each later frame (opaque, stacked above the
  // previous one) fades in over the end of the previous hold and vanishes once the next one
  // covers it; the last one fades out to reveal frame 0 again at the loop point.
  const css = [];
  let start = holds[0];
  for (let i = 1; i < frames.length; i++) {
    const end = start + holds[i];
    const last = i === frames.length - 1;
    const steps = [[0, 0], [start - fade, 0], [start, 1]];
    if (last) steps.push([total - fade, 1], [total, 0]);
    else steps.push([end, 1], [end, 0], [total, 0]);
    const k = [];
    let prev = -1;
    for (const [t, op] of steps) {
      const p = Math.max(pct(t), prev + 0.01);
      k.push(`${r(p)}%{opacity:${op}}`);
      prev = p;
    }
    css.push(`@keyframes f${i}{${k.join('')}}`, `.f${i}{opacity:0;animation:f${i} ${total}s linear infinite;${at}}`);
    start = end;
  }
  parts.push(`<style>${css.join('\n')}\n@media (prefers-reduced-motion: reduce){g[class^=f]:not(.f0){animation:none;opacity:0}}</style>`);
  frames.forEach((f, i) => {
    parts.push(`<g class="f${i}"><rect x="1" y="${barH + 1}" width="${width - 2}" height="${height - barH - 2}" rx="9" fill="${theme.background}"/>`);
    parts.push(renderFrame(f, cols, nrows));
    parts.push('</g>');
  });
}
parts.push('</svg>');
writeFileSync(o.out, parts.join('\n') + '\n');
process.stderr.write(`${o.out}: ${width}x${height}, ${frames.length} frame(s), ${cols}x${nrows} cells\n`);
