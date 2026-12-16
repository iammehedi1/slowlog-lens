import type { Timeline } from '../analyze.ts';
import { esc, NEUTRAL, type FlameNode } from '../flame.ts';
import { fmtTime } from './common.ts';

// ---------------------------------------------------------------------------
// Timeline SVG (also re-rendered by the client at the container's width)

export function timelineSvg(tl: Timeline, color: (owner: string) => { stroke: string }, width: number, height = 168): string {
  const n = tl.buckets.length;
  if (n === 0) return '';
  const padL = 34, padB = 22, padT = 8;
  const plotW = width - padL - 4;
  const plotH = height - padB - padT;
  const totals = tl.buckets.map((_, i) => tl.byCulprit.reduce((s, x) => s + (x.counts[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const bw = plotW / n;
  const gap = bw > 4 ? 1 : 0;
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const out: string[] = [`<svg class="tl-svg" xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Slow requests per ${tl.bucketMinutes === 1 ? 'minute' : `${tl.bucketMinutes} minutes`}, peak ${max}">`];
  for (let v = 0; v <= top; v += step) {
    out.push(`<line class="grid" x1="${padL}" x2="${width - 4}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${padL - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  for (let i = 0; i < n; i++) {
    let acc = 0;
    const x = padL + i * bw;
    const segs: string[] = [];
    for (const s of tl.byCulprit) {
      const v = s.counts[i] ?? 0;
      if (!v) continue;
      const y0 = y(acc), y1 = y(acc + v);
      const fill = s.key === 'other' ? NEUTRAL.other : color(s.key).stroke === '#b4bbc5' ? '#9aa3ae' : color(s.key).stroke;
      segs.push(`<rect x="${(x + gap / 2).toFixed(2)}" y="${y1.toFixed(2)}" width="${Math.max(bw - gap, 0.6).toFixed(2)}" height="${Math.max(y0 - y1 - (bw > 4 ? 0.5 : 0), 0.5).toFixed(2)}" fill="${fill}"/>`);
      acc += v;
    }
    if (segs.length) out.push(`<g class="tb" data-i="${i}"><title>${esc(`${fmtTime(tl.buckets[i]!)}: ${totals[i]} slow`)}</title>${segs.join('')}</g>`);
  }
  // X labels: about every 90 px, on round times.
  const every = Math.max(1, Math.ceil(90 / bw));
  const round = [1, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440].find((m) => m >= every * tl.bucketMinutes) ?? 1440;
  for (let i = 0; i < n; i++) {
    const t = tl.buckets[i]!;
    const minutes = +t.slice(11, 13) * 60 + +t.slice(14, 16);
    if (minutes % round !== 0) continue;
    const label = round >= 1440 ? t.slice(5, 10) : t.slice(11, 16);
    out.push(`<text class="ax" x="${(padL + i * bw + bw / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle">${label}</text>`);
  }
  out.push(`<line class="base" x1="${padL}" x2="${width - 4}" y1="${y(0)}" y2="${y(0)}"/></svg>`);
  return out.join('');
}

function niceStep(max: number): number {
  const raw = max / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10;
}

// ---------------------------------------------------------------------------

export type PackedNode = [name: string, owner: number, value: number, children: PackedNode[]];

/** Compact tree for the embedded JSON: owners are interned. */
export function packTree(root: FlameNode): { owners: string[]; root: PackedNode } {
  const owners: string[] = [];
  const idx = new Map<string, number>();
  const intern = (owner: string): number => {
    let i = idx.get(owner);
    if (i === undefined) {
      i = owners.push(owner) - 1;
      idx.set(owner, i);
    }
    return i;
  };
  let packed: PackedNode | undefined;
  const stack: [FlameNode, PackedNode[] | null][] = [[root, null]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [n, parent] = top;
    const node: PackedNode = [n.name, intern(n.owner), n.value, []];
    if (parent) parent.push(node);
    else packed = node;
    for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i]!, node[3]]);
  }
  return { owners, root: packed! };
}

export function unpackTree(p: { owners: string[]; root: PackedNode }): FlameNode {
  const make = (n: PackedNode): FlameNode => ({ name: n[0], owner: p.owners[n[1]]!, value: n[2], children: [] });
  const root = make(p.root);
  const stack: [PackedNode, FlameNode][] = [[p.root, root]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [n, f] = top;
    for (const c of n[3]) {
      const child = make(c);
      f.children.push(child);
      stack.push([c, child]);
    }
  }
  return root;
}

