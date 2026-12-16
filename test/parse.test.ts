import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LineSplitter, parseText, SlowlogParser, type Entry, type ParseWarning } from '../src/core/parse.ts';

const SAMPLE = `
[16-Dec-2026 10:15:32]  [pool www] pid 12345
script_filename = /srv/www/example.test/index.php
[0x00007f3b8a213e40] curl_exec() /srv/www/example.test/wp-includes/Requests/src/Transport/Curl.php:205
[0x00007f3b8a213d80] request() /srv/www/example.test/wp-includes/Requests/src/Requests.php:469
[0x00007f3b8a213c00] require() /srv/www/example.test/index.php:17

[16-Dec-2026 10:15:40.123456]  [pool shop-example.test] pid 9
script_filename = /srv/www/example.test/wp-cron.php
[0x00007f3b8a213e40] sleep() /srv/www/example.test/wp-content/plugins/x/x.php:3
`;

test('parses headers, script and frames (PHP 8 format)', () => {
  const { entries, warnings } = parseText(SAMPLE);
  assert.equal(warnings.length, 0);
  assert.equal(entries.length, 2);
  const [a, b] = entries as [Entry, Entry];
  assert.equal(a.time, '2026-12-16T10:15:32');
  assert.equal(a.pool, 'www');
  assert.equal(a.pid, 12345);
  assert.equal(a.script, '/srv/www/example.test/index.php');
  assert.equal(a.line, 2);
  assert.deepEqual(a.frames[0], { fn: 'curl_exec', file: '/srv/www/example.test/wp-includes/Requests/src/Transport/Curl.php', line: 205 });
  assert.equal(a.frames.length, 3);
  // log_level = debug adds microseconds; pool names may contain dots and dashes
  assert.equal(b.time, '2026-12-16T10:15:40');
  assert.equal(b.pool, 'shop-example.test');
  assert.equal(b.pid, 9);
});

test('accepts frames without a file, ???, include markers and paths with spaces', () => {
  const { entries, warnings } = parseText(`[01-Jan-2027 00:00:01]  [pool www] pid 1
[0x00007f0000000100] mysqli_query() /var/www/My Site/wp-includes/class-wpdb.php:2349
[0x00007f00000000a0] ???
[0x00007f0000000090] foo() ???
[0x00007f0000000080] [INCLUDE_OR_EVAL] /var/www/My Site/x.php:4
[0x00007f0000000070] {closure}() /var/www/My Site/wp-includes/class-wp-hook.php:324
`);
  assert.deepEqual(warnings, []);
  const f = entries[0]!.frames;
  assert.equal(f[0]!.file, '/var/www/My Site/wp-includes/class-wpdb.php');
  assert.deepEqual(f[1], { fn: '???' });
  assert.deepEqual(f[2], { fn: 'foo' });
  assert.equal(f[3]!.fn, '[INCLUDE_OR_EVAL]');
  assert.equal(f[4]!.fn, '{closure}');
  assert.equal(entries[0]!.script, undefined);
});

test('CRLF, BOM and a missing trailing newline', () => {
  const text = '\uFEFF' + SAMPLE.trim().replace(/\n/g, '\r\n');
  const { entries, warnings } = parseText(text);
  assert.equal(warnings.length, 0);
  assert.equal(entries.length, 2);
  assert.equal(entries[1]!.frames[0]!.line, 3);
});

test('entries back to back without a blank line are split on the header', () => {
  const text = SAMPLE.replace(/\n\n\[16-Dec/, '\n[16-Dec');
  assert.equal(parseText(text).entries.length, 2);
});

test('rotation cut, empty entries and junk become warnings, not entries', () => {
  const text = `[0x00007f6a3be1d3a0] apply_filters() /x/wp-includes/class-wp-hook.php:327
script_filename = /x/index.php

[16-Dec-2026 10:15:32]  [pool www] pid 1
script_filename = /x/index.php

[16-Dec-2026 10:15:33]  [pool www] pid 2
WARNING: [pool www] child 2, script '/x/index.php' executing too slow (5.0 sec), logging
[0x1] sleep() /x/a.php:1
[16-Foo-2026 10:15:33]  [pool www] pid 3
[0x1] sleep() /x/a.php:1
`;
  const { entries, warnings } = parseText(text, 'cut.log');
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.pid, 2);
  assert.deepEqual(warnings.map((w) => [w.code, w.line]), [
    ['orphan-line', 1], ['orphan-line', 2], ['empty-entry', 4], ['unknown-line', 8], ['bad-timestamp', 10], ['orphan-line', 11],
  ]);
  assert.ok(warnings.every((w) => w.source === 'cut.log'));
});

test('long junk lines are clipped in warnings', () => {
  const { warnings } = parseText('x'.repeat(5000));
  assert.equal(warnings[0]!.text.length, 163);
});

test('warning clipping does not split a surrogate pair', () => {
  const { warnings } = parseText('x'.repeat(159) + '😀' + 'tail');
  assert.equal(warnings[0]!.code, 'unknown-line');
  assert.ok(warnings[0]!.text.endsWith('...'));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(warnings[0]!.text));
});

test('impossible calendar dates and clock values are bad-timestamp warnings', () => {
  const text = `[29-Feb-2025 10:00:00]  [pool www] pid 1
[29-Feb-2024 10:00:00]  [pool www] pid 2
[0x1] sleep() /x/a.php:1

[16-Dec-2026 24:00:00]  [pool www] pid 3
[31-Apr-2026 10:00:00]  [pool www] pid 4
[01-Jan-2026 10:60:00]  [pool www] pid 5
`;
  const { entries, warnings } = parseText(text);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.pid, 2);
  assert.equal(entries[0]!.time, '2024-02-29T10:00:00');
  assert.deepEqual(warnings.map((w) => [w.code, w.line]), [
    ['bad-timestamp', 1], ['bad-timestamp', 5], ['bad-timestamp', 6], ['bad-timestamp', 7],
  ]);
});

test('year 0000 is rejected as a bad timestamp', () => {
  const { entries, warnings } = parseText(`[01-Jan-0000 10:00:00]  [pool www] pid 1
[0x1] sleep() /x/a.php:1
`);
  assert.equal(entries.length, 0);
  assert.deepEqual(warnings.map((w) => [w.code, w.line]), [['bad-timestamp', 1], ['orphan-line', 2]]);
});

test('LineSplitter gives the same lines for any chunking', () => {
  const text = SAMPLE + 'tail without newline';
  for (const size of [1, 2, 3, 7, 64, 4096]) {
    const lines: string[] = [];
    const s = new LineSplitter((l) => lines.push(l));
    for (let i = 0; i < text.length; i += size) s.write(text.slice(i, i + size));
    s.end();
    assert.deepEqual(lines, text.split('\n'), `chunk size ${size}`);
  }
});

test('multi-source parsing keeps source names and per-source line numbers', () => {
  const entries: Entry[] = [];
  const warnings: ParseWarning[] = [];
  const p = new SlowlogParser({ entry: (e) => entries.push(e), warning: (w) => warnings.push(w) });
  for (const name of ['a.log', 'b.log']) {
    p.begin(name);
    for (const l of SAMPLE.split('\n')) p.push(l);
    p.end();
  }
  assert.deepEqual(entries.map((e) => `${e.source}:${e.line}`), ['a.log:2', 'a.log:8', 'b.log:2', 'b.log:8']);
});

test('a header at the end of one source does not swallow the next source', () => {
  const entries: Entry[] = [];
  const p = new SlowlogParser({ entry: (e) => entries.push(e), warning: () => {} });
  p.begin('a');
  p.push('[16-Dec-2026 10:15:32]  [pool www] pid 1');
  p.push('[0x1] sleep() /x/a.php:1');
  p.begin('b'); // no end() on purpose: begin() flushes
  p.push('[0x1] usleep() /x/b.php:1');
  p.end();
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.frames.length, 1);
});
