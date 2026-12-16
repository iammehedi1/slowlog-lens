import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, type Entry } from '../src/core/parse.ts';
import { analyzeEntries } from '../src/core/analyze.ts';
import { renderMarkdown } from '../src/core/render/markdown.ts';
import { renderText } from '../src/core/render/text.ts';

const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const pipeCount = (row: string) => (row.replace(/\\\|/g, '').match(/\|/g) ?? []).length;

test('Markdown tables escape pipes in code cells', () => {
  const e: Entry = {
    time: '2026-01-01T00:00:00', pool: 'www', pid: 1, script: '/srv/index.php', source: 's.log', line: 1,
    frames: [
      { fn: 'wp_remote_get', file: '/srv/wp-content/plugins/acme|co/includes/a|b.php', line: 7 },
      { fn: 'run|task', file: '/srv/wp-content/plugins/acme|co/includes/a|b.php', line: 9 },
      { fn: 'require', file: '/srv/index.php', line: 1 },
    ],
  };
  const md = renderMarkdown(analyzeEntries([e]));
  const lines = md.split('\n');
  const culprit = lines.find((l) => l.includes('acme\\|co'));
  assert.ok(culprit);
  assert.equal(pipeCount(culprit), 7);
  const blocking = lines.find((l) => l.includes('`wp_remote_get()`'));
  assert.ok(blocking);
  assert.equal(pipeCount(blocking), 6);
});

test('terminal output clipping does not split surrogate pairs', () => {
  const e: Entry = {
    time: '2026-01-01T00:00:00', pool: 'www', pid: 1, script: '/srv/index.php', source: 's.log', line: 1,
    frames: [
      { fn: 'wp_remote_get', file: '/srv/wp-content/plugins/acme/' + '😀'.repeat(60) + '.php', line: 1 },
      { fn: 'require', file: '/srv/index.php', line: 1 },
    ],
  };
  const out = renderText(analyzeEntries([e]), { width: 80, color: false });
  assert.ok(!loneSurrogate.test(out));
});

test('terminal warning samples do not split surrogate pairs', () => {
  const text = `[16-Dec-2026 10:15:32]  [pool www] pid 1
script_filename = /x/index.php
[0x1] sleep() /x/a.php:1

${'a'.repeat(49)}😀${'b'.repeat(10)}
`;
  const { entries, warnings } = parseText(text);
  assert.equal(entries.length, 1);
  assert.ok(warnings.length > 0);
  const out = renderText(analyzeEntries(entries, warnings), { width: 80, color: false });
  assert.ok(!loneSurrogate.test(out));
});

test('Markdown empty reports keep parser warnings', () => {
  const { entries, warnings } = parseText('[16-Dec-2026 10:15:32] WARNING: server reached pm.max_children\n');
  const md = renderMarkdown(analyzeEntries(entries, warnings));
  assert.match(md, /No slowlog entries found/);
  assert.match(md, /1 input lines skipped \(unknown-line: 1\)/);
});
