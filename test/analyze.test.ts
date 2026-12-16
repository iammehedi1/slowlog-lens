import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, type Entry, type Frame } from '../src/core/parse.ts';
import { analyzeEntries } from '../src/core/analyze.ts';

const frame: Frame = { fn: 'sleep', file: '/x/wp-content/plugins/acme/a.php', line: 1 };
const entry = (time: string): Entry => ({
  time, pool: 'www', pid: 1, script: '/x/index.php', frames: [frame], source: 'test.log', line: 1,
});

test('an impossible timestamp becomes a warning and does not crash analysis', () => {
  const text = `[31-Feb-2026 10:15:32]  [pool www] pid 1
[0x1] sleep() /x/wp-content/plugins/acme/a.php:1

[01-Mar-2026 10:00:00]  [pool www] pid 2
[0x1] sleep() /x/wp-content/plugins/acme/a.php:1
`;
  const { entries, warnings } = parseText(text);
  assert.equal(warnings.filter((w) => w.code === 'bad-timestamp').length, 1);
  const a = analyzeEntries(entries, warnings);
  assert.equal(a.totals.entries, 1);
  assert.deepEqual(a.timeline.buckets, ['2026-03-01T10:00']);
});

test('timeline keeps four-digit years below 100', () => {
  const text = `[01-Jan-0099 10:00:00]  [pool www] pid 1
[0x1] sleep() /x/wp-content/plugins/acme/a.php:1

[01-Jan-0099 10:05:00]  [pool www] pid 2
[0x1] sleep() /x/wp-content/plugins/acme/a.php:1
`;
  const a = analyzeEntries(parseText(text).entries);
  assert.equal(a.timeline.buckets[0], '0099-01-01T10:00');
  assert.equal(a.timeline.buckets.at(-1), '0099-01-01T10:05');
  assert.ok(a.timeline.buckets.every((b) => b.startsWith('0099-')));
});

test('timeline buckets stay at or below 240 for multi-year ranges', () => {
  const a = analyzeEntries([entry('2020-01-01T10:00:00'), entry('2022-01-01T10:00:00')]);
  assert.ok(a.timeline.buckets.length > 0 && a.timeline.buckets.length <= 240);
  const total = a.timeline.byCulprit.reduce((sum, s) => sum + s.counts.reduce((p, c) => p + c, 0), 0);
  assert.equal(total, 2);
});

test('timeline bucket cap holds at exact boundaries with unaligned starts', () => {
  const start = '2026-01-01T23:59:00';
  const startMs = Date.parse(start + 'Z');
  for (const minutes of [240 * 1440, 480 * 1440]) {
    const end = new Date(startMs + (minutes - 1) * 60000).toISOString().slice(0, 16);
    const a = analyzeEntries([entry(start), entry(end)]);
    assert.ok(a.timeline.buckets.length <= 240, `${minutes} minutes produced ${a.timeline.buckets.length} buckets`);
    const total = a.timeline.byCulprit.reduce((sum, s) => sum + s.counts.reduce((p, c) => p + c, 0), 0);
    assert.equal(total, 2);
  }
});

test('folded stack labels do not contain the frame separator', () => {
  const frames: Frame[] = [
    { fn: 'sleep', file: '/srv/wp-content/plugins/foo;bar/bar;baz.php', line: 1 },
    { fn: 'require', file: '/srv/index.php', line: 2 },
  ];
  const e: Entry = {
    time: '2026-01-01T00:00:00', pool: 'www', pid: 1, script: '/srv/index.php',
    frames, source: 'test.log', line: 1,
  };
  const a = analyzeEntries([e]);
  assert.equal(a.folded.length, 1);
  const [stack, count] = a.folded[0]!;
  assert.equal(count, 1);
  assert.equal(stack, 'require bar:baz.php [plugin:foo:bar];sleep [php:sleep]');
  assert.equal(stack.split(';').length, 2);
});
