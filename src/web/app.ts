/**
 * Browser analyzer for GitHub Pages. Files are streamed through the same
 * parser and analyzer as the CLI; nothing leaves the tab.
 */
import { Analyzer, type Analysis } from '../core/analyze.ts';
import { LineSplitter, SlowlogParser } from '../core/parse.ts';
import { renderHtml, renderReportBody } from '../core/render/html.ts';
import { renderMarkdown } from '../core/render/markdown.ts';
import { initReport } from '../report/client.ts';

declare const __VERSION__: string;

interface Source {
  name: string;
  size: number | undefined;
  open: () => Promise<ReadableStream<Uint8Array>>;
}

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;
const status = $<HTMLElement>('#status');
const results = $<HTMLElement>('#results');
const report = $<HTMLElement>('#report');
const showing = $<HTMLElement>('#showing');
const drop = $<HTMLElement>('#drop');
const fileInput = $<HTMLInputElement>('#file');
let current: { analysis: Analysis; title: string; note: string | undefined; base: string } | undefined;
let teardown: (() => void) | undefined;
let busy = false;

// ---------------------------------------------------------------------------
// Reading

function isGzip(head: Uint8Array | undefined): boolean {
  return head !== undefined && head.length >= 2 && head[0] === 0x1f && head[1] === 0x8b;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function analyze(sources: Source[], title: string, note?: string): Promise<void> {
  if (busy) return;
  busy = true;
  setBusy(true);
  const analyzer = new Analyzer({ version: __VERSION__ });
  const parser = new SlowlogParser(analyzer);
  const total = sources.reduce((n, s) => n + (s.size ?? 0), 0);
  let read = 0;
  let lastPaint = 0;
  const started = performance.now();
  try {
    for (const src of sources) {
      const raw = await src.open();
      const reader = raw.getReader();
      const initialChunks: Uint8Array[] = [];
      let headLen = 0;
      while (headLen < 2) {
        const r = await reader.read();
        if (r.done) break;
        if (r.value.length === 0) continue;
        initialChunks.push(r.value);
        headLen += r.value.length;
      }
      const head = initialChunks.length === 0 ? undefined : initialChunks.length === 1 ? initialChunks[0]! : concatBytes(initialChunks);
      const gz = isGzip(head);
      // Re-assemble the stream after peeking at the magic bytes.
      const counted = new ReadableStream<Uint8Array>({
        start(c) {
          if (head) {
            read += head.length;
            c.enqueue(head);
          }
        },
        async pull(c) {
          const r = await reader.read();
          if (r.done) return c.close();
          read += r.value.length;
          c.enqueue(r.value);
        },
        cancel: (why) => reader.cancel(why),
      });
      // shortcut: casts work around TS DOM lib stream variance (Uint8Array vs BufferSource), no runtime effect
      const asBuf = (st: ReadableStream<Uint8Array>) => st as unknown as ReadableStream<BufferSource>;
      const plain = gz ? asBuf(counted).pipeThrough(new DecompressionStream('gzip')) : counted;
      const text = asBuf(plain).pipeThrough(new TextDecoderStream());
      const before = parser.lines;
      parser.begin(src.name);
      const splitter = new LineSplitter((l) => parser.push(l));
      const tr = text.getReader();
      for (let r = await tr.read(); !r.done; r = await tr.read()) {
        splitter.write(r.value);
        const now = performance.now();
        if (now - lastPaint > 120) {
          lastPaint = now;
          progress(src.name, read, total);
          await new Promise((res) => setTimeout(res, 0));
        }
      }
      splitter.end();
      parser.end();
      analyzer.source(src.name, parser.lines - before);
    }
  } catch (e) {
    const msg = (e as Error).message || String(e);
    showError('Could not read the file', /gzip|decompress|incorrect header|invalid/i.test(msg)
      ? 'The data looks compressed but is not valid gzip. Try the uncompressed log, or re-download the .gz file.'
      : msg);
    busy = false;
    setBusy(false);
    return;
  }
  const analysis = analyzer.result();
  const ms = performance.now() - started;
  busy = false;
  setBusy(false);
  if (analysis.totals.entries === 0) {
    const sample = analysis.warnings.samples[0];
    showError(
      'No slowlog entries found',
      `Read ${analysis.totals.lines.toLocaleString('en-US')} line${analysis.totals.lines === 1 ? '' : 's'} without finding a slowlog header such as "[16-Dec-2026 10:15:32]  [pool www] pid 12345". This tool reads the pool's slowlog (request_slowlog_timeout), not the PHP error log or the FPM master log.${sample ? ` First line: ${sample.text}` : ''}`,
    );
    return;
  }
  const base = sources.length === 1 ? sources[0]!.name.replace(/(\.slow)?\.log(\.\d+)?(\.gz)?$/, '') : 'slowlog';
  current = { analysis, title, note, base };
  status.hidden = true;
  render();
  const mb = read / 1048576;
  showing.innerHTML = '';
  showing.append(
    document.createTextNode(`${analysis.totals.entries.toLocaleString('en-US')} entries from ${sources.map((s) => s.name).join(', ')}. ${mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(read / 1024))} KB`} read in ${Math.max(1, Math.round(ms))} ms, in this tab.`),
  );
}

function render(): void {
  if (!current) return;
  teardown?.();
  report.innerHTML = renderReportBody(current.analysis, { embedded: true, title: current.title, ...(current.note ? { note: current.note } : {}) });
  results.hidden = false;
  teardown = initReport(report);
}

// ---------------------------------------------------------------------------
// UI states

function setBusy(on: boolean): void {
  document.querySelectorAll<HTMLButtonElement>('.sample, #paste-go').forEach((b) => (b.disabled = on));
  fileInput.disabled = on;
  drop.classList.toggle('is-busy', on);
  if (on) {
    status.hidden = false;
    status.className = 'status is-loading';
    status.innerHTML = '<p class="st-title">Reading</p><div class="meter" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100"><span></span></div><p class="st-text"></p>';
  }
}

function progress(name: string, read: number, total: number): void {
  const bar = status.querySelector<HTMLElement>('.meter');
  const p = total ? Math.min(100, Math.round((read / total) * 100)) : undefined;
  if (bar) {
    if (p === undefined) bar.removeAttribute('aria-valuenow');
    else bar.setAttribute('aria-valuenow', String(p));
    bar.style.setProperty('--p', p === undefined ? '30%' : `${p}%`);
  }
  status.querySelector('.st-text')!.textContent = `${name}: ${(read / 1048576).toFixed(1)} MB read${p === undefined ? '' : ` (${p}%)`}`;
}

function showError(title: string, detail: string): void {
  status.hidden = false;
  status.className = 'status is-error';
  status.innerHTML = '';
  status.append(text('p', title, 'st-title'), text('p', detail, 'st-text'));
  status.setAttribute('tabindex', '-1');
  status.focus();
}

function text(tag: string, s: string, cls?: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = s;
  if (cls) el.className = cls;
  return el;
}

// ---------------------------------------------------------------------------
// Inputs

const fromFile = (f: File): Source => ({ name: f.name, size: f.size, open: async () => f.stream() });

const fromSample = (name: string): Source => ({
  name: name.replace(/^rotated-/, ''),
  size: undefined,
  open: async () => {
    const r = await fetch(`samples/${name}`);
    if (!r.ok || !r.body) throw new Error(`Sample ${name} could not be loaded (HTTP ${r.status}).`);
    return r.body;
  },
});

async function sizeSamples(sources: Source[], names: string[]): Promise<void> {
  await Promise.all(names.map(async (n, i) => {
    const r = await fetch(`samples/${n}`, { method: 'HEAD' }).catch(() => undefined);
    const len = Number(r?.headers.get('content-length'));
    if (len > 0) sources[i]!.size = len;
  }));
}

fileInput.addEventListener('change', () => {
  const files = [...(fileInput.files ?? [])];
  if (files.length) void analyze(files.map(fromFile), files.length === 1 ? 'Your slowlog' : `Your slowlogs (${files.length} files)`);
  fileInput.value = '';
});

for (const ev of ['dragenter', 'dragover'] as const) {
  drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('is-over');
  });
}
for (const ev of ['dragleave', 'drop'] as const) {
  drop.addEventListener(ev, (e) => {
    e.preventDefault();
    if (ev === 'dragleave' && drop.contains(e.relatedTarget as Node)) return;
    drop.classList.remove('is-over');
  });
}
drop.addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files ?? [])];
  if (files.length) void analyze(files.map(fromFile), files.length === 1 ? 'Your slowlog' : `Your slowlogs (${files.length} files)`);
});
// Dropping outside the zone must not navigate away from the page.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

document.querySelectorAll<HTMLButtonElement>('.sample').forEach((b) => {
  b.addEventListener('click', async () => {
    const names = b.dataset['files']!.split(',');
    const sources = names.map(fromSample);
    await sizeSamples(sources, names);
    await analyze(sources, b.textContent!.trim(), 'Synthetic sample data: paths, hosts and every plugin except WooCommerce are fictional.');
    $('#results').scrollIntoView({ block: 'start' });
  });
});

$<HTMLButtonElement>('#paste-go').addEventListener('click', () => {
  const value = $<HTMLTextAreaElement>('#paste-text').value;
  if (!value.trim()) {
    showError('Nothing to analyze', 'Paste the contents of a PHP-FPM slowlog into the box first.');
    return;
  }
  const bytes = new TextEncoder().encode(value);
  void analyze([{ name: 'pasted text', size: bytes.length, open: async () => new Blob([bytes]).stream() }], 'Pasted slowlog');
});

// ---------------------------------------------------------------------------
// Downloads (built in the tab from the analysis object)

results.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-dl]');
  if (!b || !current) return;
  const { analysis, title, note, base } = current;
  const kind = b.dataset['dl']!;
  const opts = { title, ...(note ? { note } : {}) };
  const [body, type, ext] =
    kind === 'html' ? [renderHtml(analysis, opts), 'text/html', 'html']
    : kind === 'md' ? [renderMarkdown(analysis, { title }), 'text/markdown', 'md']
    : kind === 'json' ? [JSON.stringify(analysis, null, 2) + '\n', 'application/json', 'json']
    : [analysis.folded.map(([s, n]) => `${s} ${n}`).join('\n') + '\n', 'text/plain', 'folded'];
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}-slowlog-lens.${ext}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Benchmark numbers come from the committed bench/results.json, not from this page.
fetch('bench-results.json')
  .then((r) => (r.ok ? r.json() : undefined))
  .then((b: { mbPerSec: number; node: string; cpu: string; sizeMB: number; date: string } | undefined) => {
    if (!b) return;
    $('#bench').textContent = `Parser benchmark: ${b.mbPerSec.toFixed(0)} MB/s median over ${b.sizeMB.toFixed(0)} MB of synthetic slowlog (Node ${b.node}, ${b.cpu}, ${b.date}). Method and raw runs in bench/results.json.`;
  })
  .catch(() => {});

// First paint: show the main sample so the report is visible without a file.
void (async () => {
  const names = ['northwind-store.slow.log'];
  const sources = names.map(fromSample);
  await sizeSamples(sources, names);
  await analyze(sources, 'WooCommerce store, shipping API incident', 'Synthetic sample data: paths, hosts and every plugin except WooCommerce are fictional. Drop your own slowlog above to replace it.');
})();
