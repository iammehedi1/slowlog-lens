/**
 * Flame graph model and SVG layout, shared by the CLI's HTML report (static
 * first paint) and the browser client (re-layout on resize, zoom, search).
 * Icicle orientation: the outermost frame is the top row, the blocking call
 * is at the bottom of each tower. Children are ordered by sample count.
 */

export interface FlameNode {
  name: string;
  /** Owner id parsed from the folded label: "core", "plugin:woocommerce", "php:http". */
  owner: string;
  value: number;
  children: FlameNode[];
}

const OWNER = / \[([^\]]+)\]$/;

export function splitLabel(label: string): { name: string; owner: string } {
  const m = OWNER.exec(label);
  return m ? { name: label.slice(0, m.index), owner: m[1]! } : { name: label, owner: 'core' };
}

export function buildFlameTree(folded: Iterable<readonly [string, number]>): FlameNode {
  const root: FlameNode = { name: 'all', owner: 'root', value: 0, children: [] };
  for (const [stack, count] of folded) {
    root.value += count;
    let node = root;
    for (const label of stack.split(';')) {
      const { name, owner } = splitLabel(label);
      let child = node.children.find((c) => c.name === name && c.owner === owner);
      if (!child) {
        child = { name, owner, value: 0, children: [] };
        node.children.push(child);
      }
      child.value += count;
      node = child;
    }
  }
  sortTree(root);
  return root;
}

function sortTree(root: FlameNode): void {
  const compare = (a: FlameNode, b: FlameNode) => b.value - a.value || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const stack = [root];
  for (let n = stack.pop(); n; n = stack.pop()) {
    n.children.sort(compare);
    for (const c of n.children) stack.push(c);
  }
}

export function treeDepth(root: FlameNode): number {
  let depth = 0;
  const stack: [FlameNode, number][] = [[root, 1]];
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [n, d] = top;
    if (d > depth) depth = d;
    for (const c of n.children) stack.push([c, d + 1]);
  }
  return depth;
}

// ---------------------------------------------------------------------------
// Colors: identity follows the owner component. Top third-party culprits take
// the validated categorical slots in rank order; core, PHP internals and the
// long tail stay neutral so the eye lands on attributed code first.

/** Categorical slots (dataviz reference palette, adjacent-pair CVD validated). */
export const SLOTS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const NEUTRAL = { core: '#d9dde3', php: '#e9e2d6', other: '#c3c8cf', root: '#f1f3f5', truncated: '#f6efe0' };

export interface OwnerColor { fill: string; stroke: string; text: string }

/** Light tint of a slot color so 12px labels in near-black keep >= 7:1. */
export function tint(hex: string, amount = 0.34): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(255 - (255 - c) * amount);
  const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

export function ownerColors(rankedOwners: readonly string[]): (owner: string, name?: string) => OwnerColor {
  const slot = new Map<string, string>();
  for (const id of rankedOwners) {
    if (slot.size >= SLOTS.length) break;
    if (id === 'core' || id.startsWith('php') || id === 'config') continue;
    slot.set(id, SLOTS[slot.size]!);
  }
  return (owner, name) => {
    const s = slot.get(owner);
    if (s) return { fill: tint(s), stroke: s, text: '#14171c' };
    if (owner === 'root') return name === '[truncated]'
      ? { fill: NEUTRAL.truncated, stroke: '#b8a16a', text: '#14171c' }
      : { fill: NEUTRAL.root, stroke: '#c9ced6', text: '#14171c' };
    if (owner === 'core' || owner === 'config') return { fill: NEUTRAL.core, stroke: '#b4bbc5', text: '#14171c' };
    if (owner.startsWith('php')) return { fill: NEUTRAL.php, stroke: '#bfb29b', text: '#14171c' };
    return { fill: NEUTRAL.other, stroke: '#9aa2ad', text: '#14171c' };
  };
}

export function slotOf(rankedOwners: readonly string[], owner: string): string | undefined {
  let i = 0;
  for (const id of rankedOwners) {
    if (id === 'core' || id.startsWith('php') || id === 'config') continue;
    if (i >= SLOTS.length) return undefined;
    if (id === owner) return SLOTS[i];
    i++;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Layout

export interface FlameRect {
  id: number;
  x: number;
  y: number;
  w: number;
  depth: number;
  node: FlameNode;
  /** Ancestor of the zoomed node, drawn full width and dimmed. */
  ancestor: boolean;
}

export interface LayoutOptions {
  width: number;
  rowHeight?: number;
  /** Node to zoom to (must be in the tree). */
  zoom?: FlameNode;
  minWidth?: number;
}

/** Depth-first numbering, used as stable ids in the DOM. */
export function indexTree(root: FlameNode): { nodes: FlameNode[]; parent: Map<FlameNode, FlameNode> } {
  const nodes: FlameNode[] = [];
  const parent = new Map<FlameNode, FlameNode>();
  const stack = [root];
  for (let n = stack.pop(); n; n = stack.pop()) {
    nodes.push(n);
    for (let i = n.children.length - 1; i >= 0; i--) {
      const c = n.children[i]!;
      parent.set(c, n);
      stack.push(c);
    }
  }
  return { nodes, parent };
}

export function layoutFlame(root: FlameNode, opts: LayoutOptions): FlameRect[] {
  const { nodes, parent } = indexTree(root);
  const id = new Map(nodes.map((n, i) => [n, i]));
  const rowH = opts.rowHeight ?? 20;
  const minW = opts.minWidth ?? 0.6;
  const rects: FlameRect[] = [];
  const zoom = opts.zoom ?? root;

  // Ancestors of the zoom target span the full width.
  const chain: FlameNode[] = [];
  for (let n: FlameNode | undefined = zoom; n; n = parent.get(n)) chain.unshift(n);
  chain.forEach((n, depth) => {
    if (n !== zoom) rects.push({ id: id.get(n)!, x: 0, y: depth * rowH, w: opts.width, depth, node: n, ancestor: true });
  });

  const stack: [FlameNode, number, number, number][] = [[zoom, 0, opts.width, chain.length - 1]];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [n, x, w, depth] = next;
    rects.push({ id: id.get(n)!, x, y: depth * rowH, w, depth, node: n, ancestor: false });
    const children: [FlameNode, number, number, number][] = [];
    let cx = x;
    for (const c of n.children) {
      const cw = (c.value / n.value) * w;
      if (cw >= minW) children.push([c, cx, cw, depth + 1]);
      cx += cw;
    }
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]!);
  }
  return rects;
}

// ---------------------------------------------------------------------------
// SVG

export interface SvgOptions {
  width: number;
  rowHeight?: number;
  total: number;
  color: (owner: string, name?: string) => OwnerColor;
  /** Character width of the label font (IBM Plex Mono at 12px). */
  charWidth?: number;
}

export function flameSvg(rects: FlameRect[], opts: SvgOptions): string {
  const rowH = opts.rowHeight ?? 20;
  const cw = opts.charWidth ?? 7.25;
  const depth = rects.reduce((d, r) => Math.max(d, r.depth), 0) + 1;
  const h = depth * rowH;
  const out: string[] = [
    `<svg class="flame-svg" xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${h}" viewBox="0 0 ${opts.width} ${h}" role="group" aria-label="Flame graph">`,
  ];
  for (const r of rects) {
    const c = opts.color(r.node.owner, r.node.name);
    const pct = opts.total ? (r.node.value / opts.total) * 100 : 0;
    const label = r.node.name;
    const owner = ownerLabel(r.node.owner);
    const title = `${label}${owner ? ` (${owner})` : ''}: ${r.node.value} ${r.node.value === 1 ? 'sample' : 'samples'}, ${fmtPct(pct)}`;
    const w = Math.max(r.w - 1, 0.5);
    const text = fitLabel(label, r.w - 8, cw);
    out.push(
      `<g class="fr${r.ancestor ? ' anc' : ''}" data-id="${r.id}" tabindex="-1" aria-label="${esc(title)}">` +
        `<title>${esc(title)}</title>` +
        `<rect x="${n2(r.x)}" y="${r.y}" width="${n2(w)}" height="${rowH - 2}" rx="2" fill="${c.fill}" stroke="${c.stroke}"/>` +
        (text ? `<text x="${n2(r.x + 4)}" y="${r.y + rowH / 2 + 3}" fill="${c.text}">${esc(text)}</text>` : '') +
        `</g>`,
    );
  }
  out.push('</svg>');
  return out.join('');
}

export function fitLabel(label: string, px: number, cw: number): string {
  const max = Math.floor(px / cw);
  if (max < 3) return '';
  const chars = Array.from(label);
  if (chars.length <= max) return label;
  return chars.slice(0, max - 1).join('') + '…';
}

export function ownerLabel(owner: string): string {
  if (owner === 'core' || owner === 'root') return '';
  if (owner.startsWith('php:')) return `PHP internal, ${owner.slice(4)}`;
  return owner;
}

export function fmtPct(p: number): string {
  if (p === 0) return '0%';
  if (p < 0.1) return '<0.1%';
  return p >= 10 ? `${p.toFixed(0)}%` : `${p.toFixed(1)}%`;
}

function n2(v: number): string {
  return String(Math.round(v * 100) / 100);
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
