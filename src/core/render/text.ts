import type { Analysis } from '../analyze.ts';
import { culpritName, headline, pct, rangeText, truncationNote, waitLabel, waitMix } from './common.ts';

export interface TextOptions {
  top?: number;
  color?: boolean;
  width?: number;
}

/** Terminal report: verdict first, then culprits, blocking calls, mix, warnings. */
export function renderText(a: Analysis, o: TextOptions = {}): string {
  const top = o.top ?? 10;
  const width = Math.max(o.width ?? 120, 80);
  const b = (s: string) => (o.color ? `\x1b[1m${s}\x1b[22m` : s);
  const dim = (s: string) => (o.color ? `\x1b[2m${s}\x1b[22m` : s);
  const out: string[] = [];
  const t = a.totals;
  out.push(b(`slowlog-lens ${a.tool.version}`) + dim(` | ${t.entries} slow requests | ${rangeText(a)} | ${a.pools.length} pool${a.pools.length === 1 ? '' : 's'}, ${t.pids} PIDs`));
  if (t.entries === 0) {
    out.push('', 'No slowlog entries found.');
    if (t.warnings) out.push(`${t.warnings} lines did not match the slowlog format.`);
    return out.join('\n') + '\n';
  }
  out.push('', wrap(headline(a), width).join('\n'));

  out.push('', b('Likely culprits') + dim('  (first third-party code on the blocking path)'));
  const culpritRows = table(
    ['culprit', 'requests', 'share', 'waiting on'],
    a.culprits.slice(0, top).map((c) => [culpritName(c) + (c.via[0] ? ` via ${c.via[0].key}` : ''), String(c.count), pct(c.share), waitMix(c.waits, c.count, 2)]),
    [false, true, true, false], width,
  );
  out.push(culpritRows[0]!);
  a.culprits.slice(0, top).forEach((c, i) => {
    out.push(culpritRows[i + 1]!);
    const s = c.sites[0];
    if (s) out.push(dim(clip(`    ${s.path}${s.site ? `  ${s.site}` : ''}`, width)));
  });

  out.push('', b('Blocking calls') + dim('  (innermost frame when the slowlog timeout fired)'));
  out.push(...table(
    ['function', 'waiting on', 'requests', 'share', 'top call site'],
    a.blocking.slice(0, top).map((x) => [
      `${x.fn}()`, waitLabel(x.wait), String(x.count), pct(x.share),
      x.sites[0] ? `${x.sites[0].owner === 'core' ? '' : `${x.sites[0].owner} `}${x.sites[0].site}` : '',
    ]),
    [false, false, true, true, false], width,
  ));

  const mix = (label: string, rows: { key: string; count: number }[], fmt = (k: string) => k) =>
    `${b(label.padEnd(14))}${rows.map((r) => `${fmt(r.key)} ${pct(r.count / t.entries, 0)}`).join(dim(' | '))}`;
  out.push('', mix('Waiting on', a.waits, waitLabel), mix('Entry points', a.requestKinds), mix('Pools', a.pools));

  const note = truncationNote(a);
  if (note) out.push('', ...wrap(`Note: ${note}`, width));
  if (t.warnings) {
    out.push('', `${t.warnings} line${t.warnings === 1 ? '' : 's'} skipped: ${a.warnings.byCode.map((w) => `${w.key} ${w.count}`).join(', ')}`);
    for (const w of a.warnings.samples.slice(0, 3)) out.push(dim(`  ${w.source}:${w.line} ${w.code}: ${w.text.slice(0, safeEnd(w.text, Math.min(w.text.length, width - 30)))}`));
  }
  return out.join('\n') + '\n';
}

function table(head: string[], rows: string[][], right: boolean[], width: number): string[] {
  const all = [head, ...rows];
  const w = head.map((_, i) => Math.max(...all.map((r) => (r[i] ?? '').length)));
  // Shrink the last column to fit the terminal; it holds the long call paths.
  const fixed = w.slice(0, -1).reduce((n, x) => n + x + 2, 0);
  w[w.length - 1] = Math.max(20, Math.min(w[w.length - 1]!, width - fixed));
  return all.map((r, ri) => r.map((cell, i) => {
    const s = cell.length > w[i]! ? middle(cell, w[i]!) : cell;
    const padded = right[i] ? s.padStart(w[i]!) : s.padEnd(w[i]!);
    return ri === 0 ? padded.toUpperCase() : padded;
  }).join('  ').trimEnd());
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(' ')) {
    if (cur && cur.length + word.length + 1 > width) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Keep both ends: paths lose their line numbers when cut at the end. */
function middle(s: string, max: number): string {
  if (s.length <= max) return s;
  const keep = max - 3;
  const firstEnd = safeEnd(s, Math.ceil(keep / 2));
  const lastStart = safeStart(s, s.length - Math.floor(keep / 2));
  return s.slice(0, firstEnd) + '...' + s.slice(lastStart);
}

function safeEnd(s: string, end: number): number {
  const code = s.charCodeAt(end - 1);
  return code >= 0xd800 && code <= 0xdbff ? end - 1 : end;
}

function safeStart(s: string, start: number): number {
  const code = s.charCodeAt(start);
  return code >= 0xdc00 && code <= 0xdfff ? start + 1 : start;
}

function clip(s: string, width: number): string {
  return s.length > width ? middle(s, width) : s;
}
