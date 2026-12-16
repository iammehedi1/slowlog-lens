/**
 * Streaming parser for PHP-FPM slowlog files.
 *
 * Format written by sapi/fpm/fpm/fpm_php_trace.c (PHP 7.x and 8.x):
 *
 *   [16-Dec-2026 10:15:32]  [pool www] pid 12345
 *   script_filename = /var/www/example/index.php
 *   [0x00007f3b8a213e40] curl_exec() /var/www/example/wp-includes/Requests/src/Transport/Curl.php:205
 *   [0x00007f3b8a213d80] request() /var/www/example/wp-includes/Requests/src/Requests.php:469
 *
 * Each frame line names the function executing in that frame and the file:line
 * of its call site (the nearest user-code frame below it). Frames are listed
 * innermost first. With log_level = debug the timestamp carries microseconds.
 */

export interface Frame {
  /** Function name without the trailing "()", e.g. "curl_exec", "{closure}", "require_once". */
  fn: string;
  /** Call-site file (absolute path as logged), undefined when FPM printed none or "???". */
  file?: string;
  line?: number;
}

export interface Entry {
  /** Local wall-clock time as logged, "YYYY-MM-DDTHH:MM:SS" (no time zone in slowlogs). */
  time: string;
  pool: string;
  pid: number;
  script?: string;
  /** Innermost (blocking) frame first. */
  frames: Frame[];
  source: string;
  /** 1-based line number of the header line in its source. */
  line: number;
}

export type WarningCode =
  | 'orphan-line' // frame or script line before any header (rotated or cut file)
  | 'unknown-line' // line that matches nothing in the format
  | 'empty-entry' // header with no frames (ptrace failed or file cut)
  | 'bad-timestamp';

export interface ParseWarning {
  code: WarningCode;
  source: string;
  line: number;
  text: string;
}

const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

// [16-Dec-2026 10:15:32]  [pool www] pid 12345   (optional .123456 with log_level=debug)
const HEADER = /^\[(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\]\s+\[pool ([^\]]*)\] pid (\d+)\s*$/;
// [0x00007f3b8a213e40] curl_exec() /path/file.php:205   |   [0x...] ???   |   [0x...] foo() ???
const FRAME = /^\[0x[0-9a-fA-F]+\] (\S+)(?: (?:(.+):(\d+)|\?\?\?))?\s*$/;
const SCRIPT = /^script_filename = (.*)$/;
const MAX_WARNING_TEXT = 160;

export interface ParserSink {
  entry(e: Entry): void;
  warning(w: ParseWarning): void;
}

/**
 * Line-oriented state machine. Feed lines with push(); call end() after the last
 * line of each source so a final entry without a trailing blank line is flushed.
 */
export class SlowlogParser {
  private current: Entry | undefined;
  private lineNo = 0;
  private source = '';
  lines = 0;

  constructor(private readonly sink: ParserSink) {}

  begin(source: string): void {
    this.flush();
    this.source = source;
    this.lineNo = 0;
  }

  push(raw: string): void {
    this.lineNo++;
    this.lines++;
    let line = raw;
    if (this.lineNo === 1 && line.charCodeAt(0) === 0xfeff) line = line.slice(1);
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (line.trim() === '') {
      this.flush();
      return;
    }

    if (line.charCodeAt(0) === 91 /* [ */) {
      const f = FRAME.exec(line);
      if (f) {
        if (!this.current) return this.warn('orphan-line', line);
        const frame: Frame = { fn: stripParens(f[1]!) };
        if (f[2] !== undefined) {
          frame.file = f[2];
          frame.line = Number(f[3]);
        }
        this.current.frames.push(frame);
        return;
      }
      const h = HEADER.exec(line);
      if (h) {
        this.flush();
        const month = MONTHS[capitalize(h[2]!)];
        const day = Number(h[1]);
        const year = Number(h[3]);
        const hour = Number(h[4]);
        const minute = Number(h[5]);
        const second = Number(h[6]);
        if (!month || !validTimestamp(year, Number(month), day, hour, minute, second)) {
          return this.warn('bad-timestamp', line);
        }
        this.current = {
          time: `${h[3]}-${month}-${h[1]!.padStart(2, '0')}T${h[4]}:${h[5]}:${h[6]}`,
          pool: h[7]!,
          pid: Number(h[8]),
          frames: [],
          source: this.source,
          line: this.lineNo,
        };
        return;
      }
    }

    const s = SCRIPT.exec(line);
    if (s) {
      if (!this.current) return this.warn('orphan-line', line);
      this.current.script = s[1]!.trim();
      return;
    }
    this.warn('unknown-line', line);
  }

  /** Flush the pending entry (end of a source file). */
  end(): void {
    this.flush();
  }

  private flush(): void {
    const e = this.current;
    if (!e) return;
    this.current = undefined;
    if (e.frames.length === 0) {
      this.sink.warning({ code: 'empty-entry', source: e.source, line: e.line, text: `pool ${e.pool} pid ${e.pid}` });
      return;
    }
    this.sink.entry(e);
  }

  private warn(code: WarningCode, text: string): void {
    this.sink.warning({
      code,
      source: this.source,
      line: this.lineNo,
      text: clip(text, MAX_WARNING_TEXT) + (text.length > MAX_WARNING_TEXT ? '...' : ''),
    });
  }
}

function validTimestamp(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  if (year < 1 || hour > 23 || minute > 59 || second > 59 || day < 1) return false;
  const d = new Date(0);
  d.setUTCFullYear(year, month, 0);
  return day <= d.getUTCDate();
}

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const end = isHighSurrogate(s.charCodeAt(max - 1)) ? max - 1 : max;
  return s.slice(0, end);
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function stripParens(fn: string): string {
  return fn.endsWith('()') ? fn.slice(0, -2) : fn;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Convenience: parse a whole string (tests, browser paste). */
export function parseText(text: string, source = 'input'): { entries: Entry[]; warnings: ParseWarning[]; lines: number } {
  const entries: Entry[] = [];
  const warnings: ParseWarning[] = [];
  const p = new SlowlogParser({ entry: (e) => entries.push(e), warning: (w) => warnings.push(w) });
  p.begin(source);
  for (const l of splitLines(text)) p.push(l);
  p.end();
  return { entries, warnings, lines: p.lines };
}

/** Split text on \n; a trailing newline does not produce an extra empty line. */
export function splitLines(text: string): string[] {
  const lines = text.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Incremental line splitter for chunked input (Node streams, browser ReadableStream).
 * Keeps the partial last line between chunks.
 */
export class LineSplitter {
  private rest = '';
  constructor(private readonly onLine: (line: string) => void) {}
  write(chunk: string): void {
    const text = this.rest + chunk;
    let start = 0;
    let nl = text.indexOf('\n', start);
    while (nl !== -1) {
      this.onLine(text.slice(start, nl));
      start = nl + 1;
      nl = text.indexOf('\n', start);
    }
    this.rest = text.slice(start);
  }
  end(): void {
    if (this.rest !== '') this.onLine(this.rest);
    this.rest = '';
  }
}
