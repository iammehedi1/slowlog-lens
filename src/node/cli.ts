import { writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_ATTRIBUTION } from '../core/attribute.ts';
import { Analyzer, type Analysis } from '../core/analyze.ts';
import { SlowlogParser } from '../core/parse.ts';
import { renderHtml } from '../core/render/html.ts';
import { renderMarkdown } from '../core/render/markdown.ts';
import { renderText } from '../core/render/text.ts';
import { VERSION } from '../generated/assets.ts';
import { feedSource } from './read.ts';

const FORMATS = ['table', 'markdown', 'json', 'folded', 'html'] as const;
type Format = (typeof FORMATS)[number];

export const EXIT = { ok: 0, input: 1, usage: 2, empty: 3 } as const;

const HELP = `slowlog-lens ${VERSION}
WordPress-aware PHP-FPM slowlog analyzer. Reads slowlogs (plain or gzip),
attributes every slow request to the plugin, theme or core code on its
blocking path, and classifies what it was waiting on.

Usage
  slowlog-lens [options] <slowlog>...      use - for stdin; .gz is detected

Output
  -f, --format <fmt>     table (default), markdown, json, folded, html
  -o, --output <file>    write to a file; format follows the extension
                         (.html .md .json .folded) unless --format is set
      --top <n>          rows per table (default 10)
      --title <text>     title for html and markdown reports
      --no-color         plain terminal output (NO_COLOR is honoured too)

Attribution
      --pool <name>      only entries from this pool (repeatable)
      --platform <id>    look through this platform to the code calling it
                         (default plugin:woocommerce; "none" disables)
      --passthrough <id> skip wrapper code when attributing (repeatable;
                         default drop-in:db.php, plugin:query-monitor,
                         plugin:debug-bar)

  -h, --help             show this help
  -v, --version          print the version

Exit codes
  0 report written   1 unreadable input or unwritable output
  2 bad arguments    3 input read but no slowlog entries found

Examples
  slowlog-lens /var/log/php-fpm/www-slow.log
  slowlog-lens www-slow.log.1.gz www-slow.log -o report.html
  slowlog-lens -f folded www-slow.log | flamegraph.pl > flame.svg
  slowlog-lens -f json www-slow.log | jq '.culprits[0]'
`;

export interface IO {
  stdout: { write(s: string): unknown; isTTY?: boolean; columns?: number };
  stderr: { write(s: string): unknown };
}

export async function main(argv: string[], io: IO = { stdout: process.stdout, stderr: process.stderr }): Promise<number> {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: 'string', short: 'f' },
        output: { type: 'string', short: 'o' },
        top: { type: 'string', default: '10' },
        title: { type: 'string' },
        pool: { type: 'string', multiple: true },
        platform: { type: 'string', multiple: true },
        passthrough: { type: 'string', multiple: true },
        'no-color': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (e) {
    io.stderr.write(`slowlog-lens: ${(e as Error).message}\nTry: slowlog-lens --help\n`);
    return EXIT.usage;
  }
  const v = args.values;
  if (v.help) return io.stdout.write(HELP), EXIT.ok;
  if (v.version) return io.stdout.write(`${VERSION}\n`), EXIT.ok;
  if (args.positionals.length === 0) {
    io.stderr.write('slowlog-lens: no input files. Pass one or more slowlogs, or - for stdin.\nTry: slowlog-lens --help\n');
    return EXIT.usage;
  }
  const format = (v.format ?? formatFromExt(v.output) ?? 'table') as Format;
  if (!FORMATS.includes(format)) {
    io.stderr.write(`slowlog-lens: unknown format "${v.format}". Use one of: ${FORMATS.join(', ')}\n`);
    return EXIT.usage;
  }
  const top = Number(v.top);
  if (!Number.isInteger(top) || top < 1) {
    io.stderr.write(`slowlog-lens: --top must be a positive integer, got "${v.top}"\n`);
    return EXIT.usage;
  }

  const platforms = v.platform?.includes('none') ? new Set<string>() : new Set(v.platform ?? DEFAULT_ATTRIBUTION.platforms);
  const passthrough = new Set([...DEFAULT_ATTRIBUTION.passthrough, ...(v.passthrough ?? [])]);
  const analyzer = new Analyzer({
    version: VERSION,
    attribution: { platforms, passthrough },
    ...(v.pool ? { pools: new Set(v.pool) } : {}),
  });
  const parser = new SlowlogParser(analyzer);
  const names = uniqueNames(args.positionals);
  for (const [i, path] of args.positionals.entries()) {
    try {
      const { lines } = await feedSource(path, parser, names[i]);
      analyzer.source(names[i]!, lines);
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      const why = err.code === 'ENOENT' ? 'no such file' : err.code === 'Z_DATA_ERROR' ? 'corrupt gzip data' : err.message;
      io.stderr.write(`slowlog-lens: ${path}: ${why}\n`);
      return EXIT.input;
    }
  }
  const a = analyzer.result();
  const color = !v['no-color'] && !process.env['NO_COLOR'] && !v.output && Boolean(io.stdout.isTTY);
  const out = render(a, format, { top, color, title: v.title, width: io.stdout.columns });
  if (v.output) {
    try {
      writeFileSync(v.output, out);
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      const why = err.code === 'ENOENT' ? 'no such directory' : err.code === 'EACCES' ? 'permission denied' : err.code === 'EISDIR' ? 'is a directory' : err.message;
      io.stderr.write(`slowlog-lens: ${v.output}: ${why}\n`);
      return EXIT.input;
    }
    io.stderr.write(`slowlog-lens: wrote ${v.output} (${format}, ${a.totals.entries} entries)\n`);
  } else io.stdout.write(out);

  if (a.totals.entries === 0) {
    io.stderr.write(`slowlog-lens: read ${a.totals.lines} lines but found no slowlog entries. Is this a PHP-FPM slowlog (request_slowlog_timeout)?\n`);
    return EXIT.empty;
  }
  return EXIT.ok;
}

function render(a: Analysis, f: Format, o: { top: number; color: boolean; title: string | undefined; width: number | undefined }): string {
  switch (f) {
    case 'json': return JSON.stringify(a, null, 2) + '\n';
    case 'folded': return a.folded.map(([s, n]) => `${s} ${n}`).join('\n') + (a.folded.length ? '\n' : '');
    case 'markdown': return renderMarkdown(a, { top: o.top, ...(o.title ? { title: o.title } : {}) });
    case 'html': return renderHtml(a, { top: o.top, ...(o.title ? { title: o.title } : {}) });
    default: return renderText(a, { top: o.top, color: o.color, ...(o.width ? { width: o.width } : {}) });
  }
}

function formatFromExt(path: string | undefined): Format | undefined {
  if (!path) return undefined;
  return ({ '.html': 'html', '.htm': 'html', '.md': 'markdown', '.json': 'json', '.folded': 'folded' } as const)[extname(path).toLowerCase() as '.html'];
}

/** Use base names as source labels; fall back to full paths when they collide. */
function uniqueNames(paths: string[]): string[] {
  const base = paths.map((p) => (p === '-' ? 'stdin' : basename(p)));
  return base.map((b, i) => (base.indexOf(b) !== base.lastIndexOf(b) ? paths[i]! : b));
}
