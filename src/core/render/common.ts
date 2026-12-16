import { WAIT_LABEL, type WaitClass } from '../attribute.ts';
import type { Analysis, CulpritRow, Count } from '../analyze.ts';

export function pct(n: number, digits = 1): string {
  return `${(n * 100).toFixed(digits)}%`;
}

export function waitLabel(key: string): string {
  return WAIT_LABEL[key as WaitClass] ?? key;
}

/** "External HTTP 92%, Sleep 8%" */
export function waitMix(waits: Count[], total: number, max = 2): string {
  return waits.slice(0, max).map((w) => `${waitLabel(w.key)} ${pct(w.count / total, 0)}`).join(', ');
}

export function culpritName(c: Pick<CulpritRow, 'id' | 'kind' | 'slug'>): string {
  switch (c.kind) {
    case 'core': return 'WordPress core';
    case 'plugin': return `${c.slug} (plugin)`;
    case 'mu-plugin': return `${c.slug} (mu-plugin)`;
    case 'theme': return `${c.slug} (theme)`;
    case 'drop-in': return `${c.slug} (drop-in)`;
    case 'vendor': return `${c.slug} (Composer package)`;
    default: return c.id === 'truncated' ? 'Unknown (stack truncated)' : c.id;
  }
}

/** Human time from "YYYY-MM-DDTHH:MM:SS". */
export function fmtTime(t: string, seconds = false): string {
  return t.replace('T', ' ').slice(0, seconds ? 19 : 16);
}

export function rangeText(a: Analysis): string {
  if (!a.range) return 'no entries';
  const { first, last } = a.range;
  return first.slice(0, 10) === last.slice(0, 10)
    ? `${fmtTime(first)} to ${last.slice(11, 16)}`
    : `${fmtTime(first)} to ${fmtTime(last)}`;
}

/** One-sentence verdict used as the headline in every output format. */
export function headline(a: Analysis): string {
  const top = a.culprits[0];
  if (!top) return 'No slowlog entries found.';
  const site = top.sites[0];
  const where = site ? ` Most common path: ${site.path}${site.site ? ` at ${site.site}` : ''}.` : '';
  const via = top.via[0] ? ` Called through ${top.via[0].key}.` : '';
  const lead = top.kind === 'core'
    ? `WordPress core is on the blocking path of ${pct(top.share)} of slow requests (${top.count} of ${a.totals.entries}) with no third-party code below it`
    : `${culpritName(top)} is the likely culprit in ${pct(top.share)} of slow requests (${top.count} of ${a.totals.entries})`;
  return `${lead}, waiting on ${waitMix(top.waits, top.count)}.${where}${via}`;
}

export function truncationNote(a: Analysis): string | undefined {
  if (a.totals.truncated === 0) return undefined;
  return `${a.totals.truncated} of ${a.totals.entries} stacks were cut at request_slowlog_trace_depth (deepest stack: ${a.totals.maxDepth} frames). Blocking frames are exact; a culprit is only missed when third-party code sits solely in the cut-off outer frames, and those requests are counted as "truncated stack" instead of core. Raise request_slowlog_trace_depth (default 20) to 50 or more for WordPress.`;
}
