import type { Analysis } from '../analyze.ts';
import { WAIT_LABEL, type WaitClass } from '../attribute.ts';
import { buildFlameTree, esc, flameSvg, layoutFlame, NEUTRAL, ownerColors, SLOTS } from '../flame.ts';
import { packTree, timelineSvg } from './charts.ts';
import { CLIENT_JS, FONT_CSS, REPORT_CSS } from '../../generated/assets.ts';
import { culpritName, fmtTime, pct, rangeText, truncationNote, waitLabel, waitMix } from './common.ts';

export interface HtmlOptions {
  title?: string;
  top?: number;
  /** Shown under the title, e.g. "Synthetic sample data". */
  note?: string;
  /** Inside a page that already has an h1: the report title becomes an h2. */
  embedded?: boolean;
}

/** Complete, self-contained HTML document (fonts, CSS and script inlined). */
export function renderHtml(a: Analysis, o: HtmlOptions = {}): string {
  const title = o.title ?? 'PHP-FPM slowlog report';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="slowlog-lens ${esc(a.tool.version)}">
<title>${esc(title)}</title>
<style>${FONT_CSS}${REPORT_CSS}</style>
</head>
<body class="sl-standalone">
<a class="sl-skip" href="#sl-culprits">Skip to culprits</a>
<main class="sl-report">
${renderReportBody(a, { ...o, title })}
</main>
<script>${CLIENT_JS}</script>
</body>
</html>
`;
}

/** Report markup shared by the standalone HTML file and the browser analyzer. */
export function renderReportBody(a: Analysis, o: HtmlOptions = {}): string {
  const top = o.top ?? 12;
  const t = a.totals;
  const ranked = a.culprits.map((c) => c.id);
  const color = ownerColors(ranked);
  const swatch = (id: string) => {
    const c = color(id);
    return `<span class="sw" style="--sw:${c.stroke};--sw-fill:${c.fill}" aria-hidden="true"></span>`;
  };
  const h: string[] = [];

  h.push(`<header class="r-head">
${o.embedded ? `<h2 class="r-title">${esc(o.title ?? 'PHP-FPM slowlog report')}</h2>` : `<h1>${esc(o.title ?? 'PHP-FPM slowlog report')}</h1>`}
${o.note ? `<p class="r-note">${esc(o.note)}</p>` : ''}
<dl class="r-meta">
${meta('Slow requests', fmtInt(t.entries))}
${meta('Window', esc(rangeText(a)))}
${meta('Pools', esc(a.pools.map((p) => p.key).join(', ') || 'none'))}
${meta('Worker PIDs', fmtInt(t.pids))}
${meta('Sources', esc(a.sources.map((s) => s.name).join(', ')))}
</dl>
</header>`);

  if (t.entries === 0) {
    h.push(`<section class="r-empty"><h2>No slowlog entries found</h2><p>Read ${fmtInt(t.lines)} lines without finding a header like <code>[16-Dec-2026 10:15:32]  [pool www] pid 12345</code>. Check that the file is the pool's <code>slowlog</code> path and that <code>request_slowlog_timeout</code> is set.</p>${warningsBlock(a)}</section>`);
    return h.join('\n');
  }

  // Verdict
  const lead = a.culprits[0]!;
  const site = lead.sites[0];
  h.push(`<section class="r-verdict" aria-labelledby="sl-verdict-h">
<h2 id="sl-verdict-h">Likely culprit</h2>
<p class="v-name">${swatch(lead.id)}<span>${esc(culpritName(lead))}</span><span class="v-share">${pct(lead.share)}<span class="v-of"> of slow requests</span></span></p>
<p class="v-text">${esc(verdictDetail(a))}</p>
${site ? `<p class="v-path"><code>${esc(site.path)}</code>${site.site ? ` <span class="v-site">at <code>${esc(site.site)}</code></span>` : ''}</p>` : ''}
${shareStrip(a, color)}
</section>`);

  // Culprit table
  h.push(`<section id="sl-culprits" class="r-sec" aria-labelledby="sl-culprits-h">
<div class="sec-head"><h2 id="sl-culprits-h">Culprits</h2><p>The first plugin, theme, mu-plugin or drop-in on each request's blocking path, reading from the blocking call outwards. WooCommerce is looked through to the extension or theme that called it.</p></div>
<div class="tbl-wrap"><table class="tbl culprits">
<thead><tr><th scope="col">Culprit</th><th scope="col" class="num">Requests</th><th scope="col" class="num">Share</th><th scope="col">Waiting on</th><th scope="col">Call path in culprit code</th><th scope="col">Entry points</th></tr></thead>
<tbody>
${a.culprits.slice(0, top).map((c) => `<tr data-owner="${esc(c.id)}">
<th scope="row"><button type="button" class="hl" data-owner="${esc(c.id)}" aria-pressed="false" title="Highlight in the flame graph">${swatch(c.id)}<span>${esc(culpritName(c))}</span></button>${c.via.length ? `<span class="via">via ${esc(c.via.map((v) => v.key).join(', '))}</span>` : ''}</th>
<td class="num">${fmtInt(c.count)}</td>
<td class="num share"><span class="sh" aria-hidden="true"><span style="--w:${(c.share * 100).toFixed(1)}%"></span></span>${pct(c.share)}</td>
<td>${esc(waitMix(c.waits, c.count, 2))}</td>
<td class="paths">${c.sites.slice(0, 1).map(siteHtml).join('')}${c.sites.length > 1 ? `<details><summary>${c.sites.length - 1} more path${c.sites.length > 2 ? 's' : ''}</summary>${c.sites.slice(1).map(siteHtml).join('')}</details>` : ''}</td>
<td>${c.requestKinds.slice(0, 3).map((k) => `<span class="nw">${esc(`${k.key} ${pct(k.count / c.count, 0)}`)}</span>`).join(', ')}</td>
</tr>`).join('\n')}
</tbody></table></div>
${a.culprits.length > top ? `<p class="more">${a.culprits.length - top} more culprits in the JSON output.</p>` : ''}
</section>`);

  // Flame graph
  const tree = buildFlameTree(a.folded);
  const width = 1200;
  const rects = layoutFlame(tree, { width });
  h.push(`<section id="sl-flame" class="r-sec" aria-labelledby="sl-flame-h">
<div class="sec-head"><h2 id="sl-flame-h">Flame graph</h2><p>One sample per slow request, captured when <code>request_slowlog_timeout</code> fired. The outermost frame is on top and the blocking call at the bottom of each tower; width is the share of slow requests. Colour shows who owns the code in each frame.</p></div>
<div class="flame-tools">
<label class="search"><span>Search frames</span><input type="search" class="flame-search" placeholder="function or plugin, e.g. curl_exec" autocomplete="off" spellcheck="false"></label>
<button type="button" class="btn flame-reset" disabled>Reset zoom</button>
<p class="flame-match" aria-live="polite"></p>
</div>
${legend(a, color)}
<div class="flame-box" data-total="${tree.value}">
${flameSvg(rects, { width, total: tree.value, color })}
</div>
<p class="flame-detail" aria-live="polite">Hover or focus a frame for details. Click or press Enter to zoom; Escape zooms out. Arrow keys move between frames.</p>
<script type="application/json" class="flame-data">${jsonForScript({ tree: packTree(tree), owners: ranked })}</script>
</section>`);

  // Timeline
  h.push(`<section id="sl-timeline" class="r-sec" aria-labelledby="sl-timeline-h">
<div class="sec-head"><h2 id="sl-timeline-h">Slow requests over time</h2><p>${a.timeline.bucketMinutes === 1 ? 'Per minute' : `Per ${a.timeline.bucketMinutes} minutes`}, stacked by culprit, in the server's local time as written in the log.</p></div>
${legend(a, color, false)}
<div class="tl-box">${timelineSvg(a.timeline, color, 1200)}</div>
<p class="tl-detail" aria-live="polite"></p>
${busiest(a)}
<script type="application/json" class="timeline-data">${jsonForScript({ timeline: a.timeline, owners: ranked, names: Object.fromEntries(a.culprits.map((c) => [c.id, culpritName(c)])) })}</script>
</section>`);

  // Blocking calls + mixes
  h.push(`<div class="r-split">
<section class="r-sec" aria-labelledby="sl-block-h">
<div class="sec-head"><h2 id="sl-block-h">Blocking calls</h2><p>The innermost frame of each sample: what PHP was inside when the timeout fired.</p></div>
<div class="tbl-wrap"><table class="tbl blocking">
<thead><tr><th scope="col">Function</th><th scope="col">Waiting on</th><th scope="col" class="num">Requests</th><th scope="col">Top call site</th></tr></thead>
<tbody>
${a.blocking.slice(0, top).map((b) => `<tr><th scope="row"><code>${esc(b.fn)}()</code></th><td>${esc(waitLabel(b.wait))}</td><td class="num">${fmtInt(b.count)}</td><td>${b.sites[0] ? `${b.sites[0].owner === 'core' ? '' : `<span class="owner">${esc(b.sites[0].owner)}</span> `}<code>${esc(b.sites[0].site)}</code>` : ''}</td></tr>`).join('\n')}
</tbody></table></div>
</section>
<section class="r-sec" aria-labelledby="sl-mix-h">
<div class="sec-head"><h2 id="sl-mix-h">Mix</h2><p>Share of slow requests.</p></div>
${bars('Waiting on', a.waits.map((w) => ({ label: WAIT_LABEL[w.key as WaitClass] ?? w.key, count: w.count })), t.entries)}
${bars('Entry point', a.requestKinds.map((w) => ({ label: w.key, count: w.count })), t.entries)}
${bars('Pool', a.pools.map((w) => ({ label: w.key, count: w.count })), t.entries)}
</section>
</div>`);

  const trunc = truncationNote(a);
  if (trunc || t.warnings) {
    h.push(`<section class="r-sec r-notes" aria-labelledby="sl-notes-h"><h2 id="sl-notes-h">Input notes</h2>${trunc ? `<p>${esc(trunc)}</p>` : ''}${warningsBlock(a)}</section>`);
  }

  h.push(`<footer class="r-foot"><p>Generated by <a href="https://github.com/iammehedi1/slowlog-lens">slowlog-lens</a> ${esc(a.tool.version)} from ${fmtInt(t.lines)} lines. A slowlog entry is a single stack sample per slow request, not a full profile: it shows where each request was at the moment it crossed the timeout. Function names have no class prefix because PHP-FPM does not log one; times are the server's local time.</p></footer>`);
  return h.join('\n');
}

/** Second line of the verdict: what the headline number is made of. */
function verdictDetail(a: Analysis): string {
  const c = a.culprits[0]!;
  const parts = [`${c.count} of ${a.totals.entries} slow requests, waiting on ${waitMix(c.waits, c.count, 3)}.`];
  parts.push(`Entry points: ${c.requestKinds.slice(0, 3).map((k) => `${k.key} ${pct(k.count / c.count, 0)}`).join(', ')}.`);
  if (c.via[0]) parts.push(`Reached through ${c.via[0].key}.`);
  const sameDay = c.first.slice(0, 10) === c.last.slice(0, 10);
  parts.push(c.first.slice(0, 16) === c.last.slice(0, 16) ? `Seen at ${fmtTime(c.first)}.` : `Seen from ${fmtTime(c.first)} to ${sameDay ? c.last.slice(11, 16) : fmtTime(c.last)}.`);
  const second = a.culprits[1];
  if (second) parts.push(`Next: ${culpritName(second)} at ${pct(second.share)}.`);
  return parts.join(' ');
}

function busiest(a: Analysis): string {
  const tl = a.timeline;
  const names = new Map(a.culprits.map((c) => [c.id, culpritName(c)]));
  const rows = tl.buckets.map((b, i) => {
    let total = 0, best = '', bestN = 0;
    for (const s of tl.byCulprit) {
      const v = s.counts[i] ?? 0;
      total += v;
      if (v > bestN) [best, bestN] = [s.key, v];
    }
    return { b, total, best, bestN };
  }).filter((r) => r.total > 0).sort((x, y) => y.total - x.total || x.b.localeCompare(y.b)).slice(0, 10);
  const unit = tl.bucketMinutes === 1 ? 'minutes' : `${tl.bucketMinutes}-minute buckets`;
  return `<details class="tl-table"><summary>Busiest ${rows.length} ${unit} as a table</summary><div class="tbl-wrap"><table class="tbl">
<thead><tr><th scope="col">Starting</th><th scope="col" class="num">Slow requests</th><th scope="col">Largest culprit</th></tr></thead>
<tbody>${rows.map((r) => `<tr><th scope="row"><code>${esc(fmtTime(r.b))}</code></th><td class="num">${r.total}</td><td>${esc(r.best === 'other' ? 'Other' : names.get(r.best) ?? r.best)} (${r.bestN})</td></tr>`).join('')}</tbody></table></div></details>`;
}

function meta(k: string, v: string): string {
  return `<div><dt>${k}</dt><dd>${v}</dd></div>`;
}

function siteHtml(s: { path: string; site: string; count: number; example: string }): string {
  return `<div class="site"><code class="p">${esc(s.path)}</code>${s.site ? `<code class="s">${esc(s.site)}</code>` : ''}<span class="n">${fmtInt(s.count)} req, e.g. <span class="ex">${esc(s.example)}</span></span></div>`;
}

function shareStrip(a: Analysis, color: ReturnType<typeof ownerColors>): string {
  const shown = a.culprits.filter((_, i) => i < SLOTS.length);
  const rest = a.culprits.slice(SLOTS.length).reduce((n, c) => n + c.count, 0);
  const segs = shown.map((c) => ({ id: c.id, name: culpritName(c), count: c.count, fill: color(c.id).stroke === '#b4bbc5' ? NEUTRAL.core : color(c.id).stroke }));
  if (rest) segs.push({ id: 'rest', name: 'Other', count: rest, fill: NEUTRAL.other });
  const total = a.totals.entries;
  return `<div class="strip" role="img" aria-label="${esc(segs.map((s) => `${s.name} ${pct(s.count / total)}`).join(', '))}">${segs.map((s) => `<span style="flex:${s.count} 1 0;--c:${s.fill}" title="${esc(`${s.name}: ${s.count} (${pct(s.count / total)})`)}"></span>`).join('')}</div>`;
}

function legend(a: Analysis, color: ReturnType<typeof ownerColors>, frames = true): string {
  const items: string[] = [];
  for (const c of a.culprits) {
    const col = color(c.id);
    if (!SLOTS.includes(col.stroke)) continue;
    items.push(`<li><span class="sw" style="--sw:${col.stroke};--sw-fill:${col.fill}" aria-hidden="true"></span>${esc(culpritName(c))}</li>`);
  }
  if (frames) {
    items.push(`<li><span class="sw" style="--sw:#b4bbc5;--sw-fill:${NEUTRAL.core}" aria-hidden="true"></span>WordPress core</li>`);
    items.push(`<li><span class="sw" style="--sw:#bfb29b;--sw-fill:${NEUTRAL.php}" aria-hidden="true"></span>PHP internal call</li>`);
    items.push(`<li><span class="sw" style="--sw:#9aa2ad;--sw-fill:${NEUTRAL.other}" aria-hidden="true"></span>Other third-party code</li>`);
  } else {
    items.push(`<li><span class="sw" style="--sw:#9aa3ae;--sw-fill:#9aa3ae" aria-hidden="true"></span>Core and other culprits</li>`);
  }
  return `<ul class="legend" aria-label="${frames ? 'Frame colours' : 'Series colours'}">${items.join('')}</ul>`;
}

function bars(title: string, rows: { label: string; count: number }[], total: number): string {
  return `<h3>${esc(title)}</h3><ul class="hbars">${rows.map((r) => `<li><span class="l">${esc(r.label)}</span><span class="b"><span style="--w:${((r.count / total) * 100).toFixed(1)}%"></span></span><span class="v">${pct(r.count / total)}</span></li>`).join('')}</ul>`;
}

function warningsBlock(a: Analysis): string {
  if (!a.totals.warnings) return '';
  const label: Record<string, string> = {
    'orphan-line': 'frame lines before any header (file rotated or cut mid-entry)',
    'unknown-line': 'lines that are not part of the slowlog format',
    'empty-entry': 'headers with no frames (trace failed or file cut)',
    'bad-timestamp': 'headers with an unreadable timestamp',
  };
  return `<p>${fmtInt(a.totals.warnings)} line${a.totals.warnings === 1 ? '' : 's'} skipped:</p><ul class="warn">${a.warnings.byCode.map((w) => `<li><span class="num">${fmtInt(w.count)}</span> ${esc(label[w.key] ?? w.key)}</li>`).join('')}</ul>
<details><summary>First ${a.warnings.samples.length} skipped lines</summary><pre class="log">${a.warnings.samples.map((w) => esc(`${w.source}:${w.line}  ${w.text}`)).join('\n')}</pre></details>`;
}

/** JSON safe inside <script>: no "</script>" or HTML comment openers. */
function jsonForScript(v: unknown): string {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function fmtInt(n: number): string {
  return n.toLocaleString('en-US');
}

