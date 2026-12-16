import {
  classifyWait, componentOf, DEFAULT_ATTRIBUTION, findCulprit, frameOwner, isInclude, requestKind,
  type AttributionOptions, type ComponentKind, type RequestKind, type WaitClass,
} from './attribute.ts';
import type { Entry, ParseWarning, WarningCode } from './parse.ts';

export const TRUNCATED_ROOT = '[truncated]';
const TRUNCATED_COMPONENT = { kind: 'other', slug: 'truncated stack', id: 'truncated' } as const;

export interface Count { key: string; count: number }

export interface SiteRow {
  /** "fetch_rates -> wp_remote_get" */
  path: string;
  site: string;
  count: number;
  /** First entry seen with this site: "source:line". */
  example: string;
}

export interface CulpritRow {
  id: string;
  kind: ComponentKind;
  slug: string;
  count: number;
  share: number;
  waits: Count[];
  requestKinds: Count[];
  via: Count[];
  sites: SiteRow[];
  first: string;
  last: string;
}

export interface BlockingRow {
  fn: string;
  wait: WaitClass;
  count: number;
  share: number;
  /** Top call sites of the blocking function, as component + relative path. */
  sites: { owner: string; site: string; count: number }[];
}

export interface Timeline {
  bucketMinutes: number;
  /** Bucket start times, "YYYY-MM-DDTHH:MM". */
  buckets: string[];
  byWait: { key: string; counts: number[] }[];
  byCulprit: { key: string; counts: number[] }[];
}

export interface Analysis {
  tool: { name: 'slowlog-lens'; version: string };
  sources: { name: string; lines: number; entries: number }[];
  totals: {
    entries: number;
    frames: number;
    truncated: number;
    maxDepth: number;
    pids: number;
    lines: number;
    warnings: number;
  };
  range: { first: string; last: string } | null;
  pools: Count[];
  requestKinds: Count[];
  waits: Count[];
  culprits: CulpritRow[];
  blocking: BlockingRow[];
  timeline: Timeline;
  /** flamegraph.pl folded stacks, outermost frame first, sorted by count desc then stack. */
  folded: [string, number][];
  warnings: { byCode: Count[]; samples: ParseWarning[] };
}

export interface AnalyzeOptions {
  attribution?: AttributionOptions;
  /** Keep only entries from these pools. */
  pools?: ReadonlySet<string>;
  version?: string;
  /** Number of culprit rows kept per series in the timeline. */
  timelineSeries?: number;
}

interface CulpritAcc {
  id: string; kind: ComponentKind; slug: string; count: number;
  waits: Map<string, number>; kinds: Map<string, number>; via: Map<string, number>;
  sites: Map<string, SiteRow>; first: string; last: string;
}

const MAX_WARNING_SAMPLES = 20;

/** Incremental aggregator: memory grows with distinct stacks, not with entries. */
export class Analyzer {
  private readonly opts: Required<Omit<AnalyzeOptions, 'pools'>> & { pools?: ReadonlySet<string> };
  private entries = 0;
  private frames = 0;
  private truncated = 0;
  private maxDepth = 0;
  private first = '';
  private last = '';
  private readonly pids = new Set<string>();
  private readonly pools = new Map<string, number>();
  private readonly kinds = new Map<string, number>();
  private readonly waits = new Map<string, number>();
  private readonly culprits = new Map<string, CulpritAcc>();
  private readonly blocking = new Map<string, { fn: string; wait: WaitClass; count: number; sites: Map<string, { owner: string; site: string; count: number }> }>();
  private readonly folded = new Map<string, number>();
  private readonly minutes = new Map<string, Map<string, number>>();
  private readonly minuteCulprits = new Map<string, Map<string, number>>();
  private readonly sources = new Map<string, { name: string; lines: number; entries: number }>();
  private readonly warningCodes = new Map<string, number>();
  private readonly warningSamples: ParseWarning[] = [];
  private warningCount = 0;

  constructor(opts: AnalyzeOptions = {}) {
    this.opts = {
      attribution: opts.attribution ?? DEFAULT_ATTRIBUTION,
      version: opts.version ?? '0.0.0',
      timelineSeries: opts.timelineSeries ?? 6,
      ...(opts.pools ? { pools: opts.pools } : {}),
    };
  }

  /** Record per-source line counts (call once per source after parsing it). */
  source(name: string, lines: number): void {
    const s = this.sources.get(name) ?? { name, lines: 0, entries: 0 };
    s.lines += lines;
    this.sources.set(name, s);
  }

  warning(w: ParseWarning): void {
    this.warningCount++;
    inc(this.warningCodes, w.code);
    if (this.warningSamples.length < MAX_WARNING_SAMPLES) this.warningSamples.push(w);
  }

  entry(e: Entry): void {
    if (this.opts.pools && !this.opts.pools.has(e.pool)) return;
    const frames = e.frames;
    this.entries++;
    this.frames += frames.length;
    if (frames.length > this.maxDepth) this.maxDepth = frames.length;
    if (this.first === '' || e.time < this.first) this.first = e.time;
    if (e.time > this.last) this.last = e.time;
    this.pids.add(`${e.pool}\0${e.pid}`);
    inc(this.pools, e.pool);
    const src = this.sources.get(e.source) ?? { name: e.source, lines: 0, entries: 0 };
    src.entries++;
    this.sources.set(e.source, src);

    const wait = classifyWait(frames);
    const kind: RequestKind = requestKind(e);
    inc(this.waits, wait);
    inc(this.kinds, kind);

    // Likely culprit. A core-only stack that was cut at the trace depth may hide
    // third-party code in its missing outer frames, so it is not blamed on core.
    const truncated = isTruncated(e);
    const c = findCulprit(frames, this.opts.attribution);
    if (truncated && c.component.id === 'core') c.component = TRUNCATED_COMPONENT;
    let acc = this.culprits.get(c.component.id);
    if (!acc) {
      acc = {
        id: c.component.id, kind: c.component.kind, slug: c.component.slug, count: 0,
        waits: new Map(), kinds: new Map(), via: new Map(), sites: new Map(), first: e.time, last: e.time,
      };
      this.culprits.set(c.component.id, acc);
    }
    acc.count++;
    inc(acc.waits, wait);
    inc(acc.kinds, kind);
    if (c.via) inc(acc.via, c.via);
    if (e.time < acc.first) acc.first = e.time;
    if (e.time > acc.last) acc.last = e.time;
    const path = c.path;
    const site = c.site ?? '';
    const sk = `${path}\0${site}`;
    const row = acc.sites.get(sk);
    if (row) row.count++;
    else acc.sites.set(sk, { path, site, count: 1, example: `${e.source}:${e.line}` });

    // Blocking frame
    const top = frames[0]!;
    const bk = `${top.fn}\0${wait}`;
    let b = this.blocking.get(bk);
    if (!b) {
      b = { fn: top.fn, wait, count: 0, sites: new Map() };
      this.blocking.set(bk, b);
    }
    b.count++;
    const owner = componentOf(top.file);
    const bsk = `${owner.id}\0${owner.rel ?? ''}:${top.line ?? '?'}`;
    const bs = b.sites.get(bsk);
    if (bs) bs.count++;
    else b.sites.set(bsk, { owner: owner.id, site: `${owner.rel ?? '???'}:${top.line ?? '?'}`, count: 1 });

    // Folded stack, outermost first
    if (truncated) this.truncated++;
    const labels: string[] = truncated ? [TRUNCATED_ROOT] : [];
    for (let i = frames.length - 1; i >= 0; i--) labels.push(frameLabel(frames, i, wait));
    inc(this.folded, labels.join(';'));

    // Timeline
    const minute = e.time.slice(0, 16);
    let m = this.minutes.get(minute);
    if (!m) this.minutes.set(minute, (m = new Map()));
    inc(m, wait);
    let mc = this.minuteCulprits.get(minute);
    if (!mc) this.minuteCulprits.set(minute, (mc = new Map()));
    inc(mc, c.component.id);
  }

  result(): Analysis {
    const total = this.entries;
    const culprits = [...this.culprits.values()]
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
      .map<CulpritRow>((a) => ({
        id: a.id, kind: a.kind, slug: a.slug, count: a.count, share: ratio(a.count, total),
        waits: sorted(a.waits), requestKinds: sorted(a.kinds), via: sorted(a.via),
        sites: [...a.sites.values()].sort((x, y) => y.count - x.count || x.path.localeCompare(y.path)).slice(0, 5),
        first: a.first, last: a.last,
      }));
    const blocking = [...this.blocking.values()]
      .sort((a, b) => b.count - a.count || a.fn.localeCompare(b.fn))
      .map<BlockingRow>((b) => ({
        fn: b.fn, wait: b.wait, count: b.count, share: ratio(b.count, total),
        sites: [...b.sites.values()].sort((x, y) => y.count - x.count || x.site.localeCompare(y.site)).slice(0, 3),
      }));
    return {
      tool: { name: 'slowlog-lens', version: this.opts.version },
      sources: [...this.sources.values()],
      totals: {
        entries: total, frames: this.frames, truncated: this.truncated, maxDepth: this.maxDepth,
        pids: this.pids.size, lines: [...this.sources.values()].reduce((n, s) => n + s.lines, 0),
        warnings: this.warningCount,
      },
      range: total ? { first: this.first, last: this.last } : null,
      pools: sorted(this.pools),
      requestKinds: sorted(this.kinds),
      waits: sorted(this.waits),
      culprits,
      blocking,
      timeline: this.timeline(culprits),
      folded: [...this.folded.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      warnings: { byCode: sorted(this.warningCodes), samples: this.warningSamples },
    };
  }

  private timeline(culprits: CulpritRow[]): Timeline {
    if (this.entries === 0) return { bucketMinutes: 1, buckets: [], byWait: [], byCulprit: [] };
    const start = toMinutes(this.first.slice(0, 16));
    const end = toMinutes(this.last.slice(0, 16));
    const span = end - start + 1;
    const allowed = [1, 5, 10, 15, 30, 60, 180, 360, 720, 1440];
    let bucketMinutes = allowed.find((b) => {
      const f = Math.floor(start / b) * b;
      return Math.floor((end - f) / b) + 1 <= 240;
    });
    if (bucketMinutes === undefined) bucketMinutes = Math.ceil(span / 239 / 1440) * 1440;
    const first = Math.floor(start / bucketMinutes) * bucketMinutes;
    const n = Math.floor((end - first) / bucketMinutes) + 1;
    const buckets = Array.from({ length: n }, (_, i) => fromMinutes(first + i * bucketMinutes));
    const fill = (src: Map<string, Map<string, number>>, keys: string[], other: boolean) => {
      const series = new Map(keys.map((k) => [k, new Array<number>(n).fill(0)]));
      const rest = new Array<number>(n).fill(0);
      for (const [minute, counts] of src) {
        const idx = Math.floor((toMinutes(minute) - first) / bucketMinutes);
        for (const [k, v] of counts) {
          const s = series.get(k);
          if (s) s[idx]! += v;
          else rest[idx]! += v;
        }
      }
      const out = [...series].map(([key, counts]) => ({ key, counts }));
      if (other && rest.some((v) => v > 0)) out.push({ key: 'other', counts: rest });
      return out;
    };
    const waitKeys = sorted(this.waits).map((w) => w.key);
    const culpritKeys = culprits.slice(0, this.opts.timelineSeries).map((c) => c.id);
    return {
      bucketMinutes,
      buckets,
      byWait: fill(this.minutes, waitKeys, false),
      byCulprit: fill(this.minuteCulprits, culpritKeys, true),
    };
  }
}

/** Analyze already-parsed entries (tests, small inputs). */
export function analyzeEntries(entries: Iterable<Entry>, warnings: Iterable<ParseWarning> = [], opts: AnalyzeOptions = {}): Analysis {
  const a = new Analyzer(opts);
  for (const e of entries) a.entry(e);
  for (const w of warnings) a.warning(w);
  return a.result();
}

/**
 * A stack is complete when its outermost call site is the entry script FPM ran.
 * Basenames are compared because script_filename keeps symlinked deploy paths
 * (current/) while frames carry resolved paths (releases/<id>/).
 */
export function isTruncated(e: Entry): boolean {
  if (!e.script) return false;
  const bottom = e.frames[e.frames.length - 1];
  if (!bottom?.file) return true;
  return basename(bottom.file) !== basename(e.script);
}

/**
 * Folded-stack label for frame i: function name, the included file for
 * include/require frames, and the owner of the frame's code in brackets
 * when it is not WordPress core.
 */
export function frameLabel(frames: readonly import('./parse.ts').Frame[], i: number, wait: WaitClass): string {
  const f = frames[i]!;
  let name = f.fn;
  if (isInclude(f.fn) && i > 0) {
    const body = frames[i - 1]!.file;
    if (body) name += ` ${componentOf(body).rel ?? basename(body)}`;
  }
  const owner = frameOwner(frames, i, wait);
  const label = owner.kind === 'core' || owner.kind === 'config'
    ? name
    : owner.kind === 'php'
      ? `${name} [php:${wait}]`
      : `${name} [${owner.id}]`;
  return label.replace(/;/g, ':');
}

function basename(p: string): string {
  const s = p.replace(/\\/g, '/');
  return s.slice(s.lastIndexOf('/') + 1);
}

function inc(m: Map<string, number>, k: string, by = 1): void {
  m.set(k, (m.get(k) ?? 0) + by);
}

function sorted(m: Map<string, number>): Count[] {
  return [...m].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function ratio(n: number, d: number): number {
  return d === 0 ? 0 : Math.round((n / d) * 10000) / 10000;
}

function toMinutes(t: string): number {
  const d = new Date(0);
  d.setUTCFullYear(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10));
  d.setUTCHours(+t.slice(11, 13), +t.slice(14, 16), 0, 0);
  return d.getTime() / 60000;
}

function fromMinutes(m: number): string {
  return new Date(m * 60000).toISOString().slice(0, 16);
}

export type { WarningCode };
