// Property and fuzz tests: the parser must never throw, must not depend on
// how input is chunked, and the analysis must account for every entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { LineSplitter, parseText, SlowlogParser, type Entry, type ParseWarning } from '../src/core/parse.ts';
import { analyzeEntries } from '../src/core/analyze.ts';
import { buildFlameTree } from '../src/core/flame.ts';

const REAL = readFileSync('examples/northwind-store.slow.log', 'utf8');
const LEGACY = readFileSync('examples/harbor-legacy-php74.slow.log', 'utf8');
const RUNS = Number(process.env['FC_RUNS'] ?? 200);

function parseChunks(chunks: string[]): { entries: Entry[]; warnings: ParseWarning[] } {
  const entries: Entry[] = [];
  const warnings: ParseWarning[] = [];
  const p = new SlowlogParser({ entry: (e) => entries.push(e), warning: (w) => warnings.push(w) });
  p.begin('input');
  const s = new LineSplitter((l) => p.push(l));
  for (const c of chunks) s.write(c);
  s.end();
  p.end();
  return { entries, warnings };
}

const frameLine = fc.record({
  addr: fc.bigInt({ min: 0n, max: (1n << 48n) - 1n }),
  fn: fc.stringMatching(/^[A-Za-z_{][A-Za-z0-9_}]{0,30}$/),
  file: fc.option(fc.stringMatching(/^\/[A-Za-z0-9_. /-]{1,60}\.php$/), { nil: undefined }),
  line: fc.nat(99999),
});
const entryArb = fc.record({
  day: fc.integer({ min: 1, max: 28 }),
  mon: fc.constantFrom('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'),
  h: fc.integer({ min: 0, max: 23 }), m: fc.integer({ min: 0, max: 59 }), s: fc.integer({ min: 0, max: 59 }),
  micro: fc.option(fc.nat(999999), { nil: undefined }),
  pool: fc.stringMatching(/^[a-z0-9._-]{1,20}$/),
  pid: fc.integer({ min: 1, max: 4194304 }),
  script: fc.option(fc.stringMatching(/^\/[a-z0-9/._-]{1,40}\.php$/), { nil: undefined }),
  frames: fc.array(frameLine, { minLength: 1, maxLength: 30 }),
});

const p2 = (n: number) => String(n).padStart(2, '0');
type E = typeof entryArb extends fc.Arbitrary<infer T> ? T : never;
function format(e: E): string {
  const lines = [`[${p2(e.day)}-${e.mon}-2026 ${p2(e.h)}:${p2(e.m)}:${p2(e.s)}${e.micro === undefined ? '' : '.' + String(e.micro).padStart(6, '0')}]  [pool ${e.pool}] pid ${e.pid}`];
  if (e.script) lines.push(`script_filename = ${e.script}`);
  for (const f of e.frames) lines.push(`[0x${f.addr.toString(16).padStart(16, '0')}] ${f.fn}() ${f.file ? `${f.file}:${f.line}` : '???'}`);
  return lines.join('\n');
}

test('round trip: formatted entries parse back to the same fields', () => {
  fc.assert(fc.property(fc.array(entryArb, { maxLength: 8 }), fc.constantFrom('\n', '\r\n'), (es, eol) => {
    const text = es.map(format).join('\n\n').replace(/\n/g, eol) + eol;
    const { entries, warnings } = parseText(text);
    assert.equal(warnings.length, 0);
    assert.equal(entries.length, es.length);
    entries.forEach((got, i) => {
      const want = es[i]!;
      assert.equal(got.pool, want.pool);
      assert.equal(got.pid, want.pid);
      assert.equal(got.script, want.script);
      assert.equal(got.time.slice(11), `${p2(want.h)}:${p2(want.m)}:${p2(want.s)}`);
      assert.deepEqual(got.frames.map((f) => [f.fn, f.file, f.line]), want.frames.map((f) => [f.fn, f.file, f.file ? f.line : undefined]));
    });
  }), { numRuns: RUNS });
});

test('fuzz: arbitrary text never throws and every line is either used or reported', () => {
  const realLines = REAL.split('\n').slice(0, 400);
  // Mix of random binary, real slowlog lines, and real lines with one byte flipped.
  const line = fc.oneof(
    fc.string({ unit: 'binary', maxLength: 160 }),
    fc.constantFrom(...realLines),
    fc.tuple(fc.constantFrom(...realLines), fc.nat(), fc.string({ unit: 'binary', minLength: 1, maxLength: 3 }))
      .map(([l, at, ch]) => l.slice(0, at % (l.length + 1)) + ch + l.slice((at % (l.length + 1)) + 1)),
  );
  fc.assert(fc.property(fc.array(line, { maxLength: 300, size: 'max' }), fc.constantFrom('\n', '\r\n'), (lines, eol) => {
    const text = lines.join(eol);
    const r = parseText(text);
    assert.ok(r.entries.length + r.warnings.length <= r.lines);
    for (const e of r.entries) assert.ok(e.frames.length > 0 && Number.isInteger(e.pid) && /^\d{4}-\d{2}-\d{2}T/.test(e.time));
    analyzeEntries(r.entries, r.warnings);
  }), { numRuns: RUNS * 2 });
});

test('fuzz: damaged real logs (cut, spliced, garbage lines) never throw and never invent entries', () => {
  const realLines = REAL.split('\n');
  const headers = realLines.filter((l) => l.startsWith('[') && l.includes('[pool ')).length;
  fc.assert(fc.property(
    fc.array(fc.tuple(fc.nat(realLines.length - 1), fc.nat(200), fc.oneof(fc.constant(''), fc.string({ maxLength: 80 }))), { maxLength: 40 }),
    (edits) => {
      const lines = [...realLines];
      for (const [at, len, junk] of edits) lines.splice(at % lines.length, len % 7, ...(junk ? [junk] : []));
      const { entries } = parseText(lines.join('\n'));
      assert.ok(entries.length <= headers + edits.length);
      for (const e of entries) assert.ok(e.frames.length > 0);
    },
  ), { numRuns: Math.max(30, RUNS / 4) });
});

test('chunking invariance: any split of the input gives identical entries', () => {
  const whole = parseText(LEGACY);
  fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 5000 }), { minLength: 1, maxLength: 50 }), (sizes) => {
    const chunks: string[] = [];
    let i = 0, k = 0;
    while (i < LEGACY.length) {
      const n = sizes[k++ % sizes.length]!;
      chunks.push(LEGACY.slice(i, i + n));
      i += n;
    }
    const got = parseChunks(chunks);
    assert.deepEqual(got.entries, whole.entries);
    assert.deepEqual(got.warnings, whole.warnings);
  }), { numRuns: Math.max(30, RUNS / 4) });
});

test('accounting: culprits, waits, timeline, folded stacks and the flame root all sum to the entry count', () => {
  fc.assert(fc.property(fc.array(entryArb, { minLength: 1, maxLength: 40 }), (es) => {
    const { entries } = parseText(es.map(format).join('\n\n'));
    const a = analyzeEntries(entries);
    const n = a.totals.entries;
    const sum = (xs: { count: number }[]) => xs.reduce((s, x) => s + x.count, 0);
    assert.equal(n, entries.length);
    assert.equal(sum(a.culprits), n);
    assert.equal(sum(a.waits), n);
    assert.equal(sum(a.blocking), n);
    assert.equal(sum(a.requestKinds), n);
    assert.equal(a.folded.reduce((s, [, c]) => s + c, 0), n);
    assert.equal(buildFlameTree(a.folded).value, n);
    const tl = a.timeline.byCulprit.reduce((s, x) => s + x.counts.reduce((p, c) => p + c, 0), 0);
    assert.equal(tl, n);
    for (const [stack] of a.folded) assert.ok(!/;;|^;|;$/.test(stack), 'no empty frames in folded output');
  }), { numRuns: RUNS });
});
