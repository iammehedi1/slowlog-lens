// CLI behaviour and golden outputs. The goldens are examples/out/*, produced by
// the bundled CLI (scripts/render-examples.mjs); these tests run the TypeScript
// sources in-process and must produce the same bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { main } from '../src/node/cli.ts';
import { feedSource } from '../src/node/read.ts';
import { SlowlogParser, type Entry } from '../src/core/parse.ts';

function sink() {
  let data = '';
  return { write: (s: string) => ((data += s), true), get text() { return data; } };
}
async function run(...args: string[]) {
  const stdout = sink();
  const stderr = sink();
  const code = await main(args, { stdout, stderr });
  return { code, out: stdout.text, err: stderr.text };
}
const tmp = mkdtempSync(join(tmpdir(), 'slowlog-lens-'));
const STORE = 'examples/northwind-store.slow.log';
const LEGACY = 'examples/harbor-legacy-php74.slow.log';
const golden = (f: string) => readFileSync(`examples/out/${f}`, 'utf8');

test('golden: terminal table', async () => {
  assert.equal((await run(STORE)).out, golden('northwind-store.txt'));
  assert.equal((await run(LEGACY)).out, golden('harbor-legacy-php74.txt'));
});

test('golden: json, markdown, folded and html', async () => {
  for (const [fmt, file, extra] of [
    ['json', 'northwind-store.json', []],
    ['folded', 'northwind-store.folded', []],
    ['markdown', 'northwind-store.md', ['--title', 'Northwind Outfitters (synthetic WooCommerce store)']],
    ['html', 'northwind-store.html', ['--title', 'Northwind Outfitters (synthetic WooCommerce store)']],
    ['json', 'harbor-legacy-php74.json', []],
  ] as const) {
    const src = file.startsWith('harbor') ? LEGACY : STORE;
    const r = await run(src, '-f', fmt, ...extra);
    assert.equal(r.code, 0);
    assert.equal(r.out, golden(file), `${fmt} -> ${file}`);
  }
});

test('rotated .gz + current file give the same findings as the unsplit file', async () => {
  const whole = JSON.parse((await run(STORE, '-f', 'json')).out);
  const split = JSON.parse((await run('examples/rotated/northwind-store.slow.log.1.gz', 'examples/rotated/northwind-store.slow.log', '-f', 'json')).out);
  for (const k of ['totals', 'culprits', 'blocking', 'waits', 'folded', 'timeline', 'range'] as const) {
    if (k === 'totals') {
      assert.deepEqual({ ...split.totals, lines: 0 }, { ...whole.totals, lines: 0 });
    } else assert.deepEqual(split[k].map?.((x: { sites?: unknown }) => ({ ...x, sites: undefined })) ?? split[k], whole[k].map?.((x: { sites?: unknown }) => ({ ...x, sites: undefined })) ?? whole[k], k);
  }
  assert.equal(split.sources.length, 2);
});

test('gzip is detected by magic bytes, not by file name', async () => {
  const f = join(tmp, 'renamed.log');
  writeFileSync(f, gzipSync(readFileSync(LEGACY)));
  const r = await run(f, '-f', 'json');
  assert.equal(JSON.parse(r.out).totals.entries, 90);
});

test('gzip magic bytes split across stream chunks are still detected', async () => {
  const gz = gzipSync(readFileSync(LEGACY));
  const input = Readable.from((async function* () {
    yield gz.subarray(0, 1);
    yield gz.subarray(1, 64);
    yield gz.subarray(64);
  })());
  const entries: Entry[] = [];
  const parser = new SlowlogParser({ entry: (e) => entries.push(e), warning: () => {} });
  await feedSource('-', parser, 'stdin', input);
  assert.equal(entries.length, 90);
});

test('exit codes and messages', async () => {
  assert.equal((await run('--help')).code, 0);
  assert.match((await run('--help')).out, /Exit codes/);
  assert.match((await run('--version')).out, /^\d+\.\d+\.\d+\n$/);
  const usage = await run('--bogus');
  assert.equal(usage.code, 2);
  assert.match(usage.err, /Unknown option/);
  assert.equal((await run()).code, 2);
  assert.equal((await run(STORE, '--top', '0')).code, 2);
  assert.equal((await run(STORE, '-f', 'xml')).code, 2);
  const missing = await run(join(tmp, 'nope.log'));
  assert.equal(missing.code, 1);
  assert.match(missing.err, /no such file/);
  const badGz = join(tmp, 'bad.gz');
  writeFileSync(badGz, Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3, 1, 2, 3, 4, 5]));
  const corrupt = await run(badGz);
  assert.equal(corrupt.code, 1);
  const notSlowlog = join(tmp, 'error.log');
  writeFileSync(notSlowlog, '[16-Dec-2026 10:15:32] WARNING: [pool www] server reached pm.max_children setting (40), consider raising it\n');
  const empty = await run(notSlowlog);
  assert.equal(empty.code, 3);
  assert.match(empty.err, /no slowlog entries/);
  const emptyFile = join(tmp, 'empty.log');
  writeFileSync(emptyFile, '');
  const blank = await run(emptyFile);
  assert.equal(blank.code, 3);
  assert.match(blank.err, /no slowlog entries/);
  const badOutput = await run(STORE, '-o', join(tmp, 'missing-dir', 'report.md'));
  assert.equal(badOutput.code, 1);
  assert.match(badOutput.err, /no such directory/);
  assert.doesNotMatch(badOutput.err, /\n\s+at /);
});

test('output format follows the -o extension; --pool filters; --platform none', async () => {
  const out = join(tmp, 'r.md');
  const r = await run(STORE, '-o', out);
  assert.equal(r.code, 0);
  assert.match(readFileSync(out, 'utf8'), /^# PHP-FPM slowlog report/);
  const admin = JSON.parse((await run(STORE, '-f', 'json', '--pool', 'northwind-admin')).out);
  assert.deepEqual(admin.pools.map((p: { key: string }) => p.key), ['northwind-admin']);
  const plain = JSON.parse((await run(STORE, '-f', 'json', '--platform', 'none')).out);
  const withPlatform = JSON.parse((await run(STORE, '-f', 'json')).out);
  assert.equal(plain.totals.entries, withPlatform.totals.entries);
});
