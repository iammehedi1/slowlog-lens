/**
 * Report interactivity, shared by the standalone HTML report (inlined) and the
 * browser analyzer. The server-rendered SVGs are the no-JS fallback; this
 * re-lays them out at the container's real width and adds zoom, search,
 * keyboard navigation and highlight-by-culprit.
 */
import { fmtPct, flameSvg, indexTree, layoutFlame, ownerColors, ownerLabel, type FlameNode } from '../core/flame.ts';
import { timelineSvg, unpackTree, type PackedNode } from '../core/render/charts.ts';
import type { Timeline } from '../core/analyze.ts';

const ROW = 20;

/** Width available to the SVG inside a padded box. */
function innerWidth(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  return Math.max(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), 280);
}

export function initReport(root: ParentNode): () => void {
  const cleanups: (() => void)[] = [];
  const flame = root.querySelector<HTMLElement>('#sl-flame');
  if (flame) cleanups.push(initFlame(flame, root));
  const tl = root.querySelector<HTMLElement>('#sl-timeline');
  if (tl) cleanups.push(initTimeline(tl));
  return () => cleanups.forEach((c) => c());
}

function initFlame(sec: HTMLElement, root: ParentNode): () => void {
  const data = JSON.parse(sec.querySelector('.flame-data')!.textContent!) as { tree: { owners: string[]; root: PackedNode }; owners: string[] };
  const tree = unpackTree(data.tree);
  const { nodes, parent } = indexTree(tree);
  const idOf = new Map(nodes.map((n, i) => [n, i]));
  const color = ownerColors(data.owners);
  const box = sec.querySelector<HTMLElement>('.flame-box')!;
  const detail = sec.querySelector<HTMLElement>('.flame-detail')!;
  const search = sec.querySelector<HTMLInputElement>('.flame-search')!;
  const reset = sec.querySelector<HTMLButtonElement>('.flame-reset')!;
  const match = sec.querySelector<HTMLElement>('.flame-match')!;
  const highlightButtons = [...root.querySelectorAll<HTMLButtonElement>('button.hl')];
  const total = tree.value;
  let zoom: FlameNode = tree;
  let focused: FlameNode = tree;
  let width = 0;
  let query = '';

  const render = () => {
    width = innerWidth(box);
    const rects = layoutFlame(tree, { width, zoom, rowHeight: ROW });
    box.innerHTML = flameSvg(rects, { width, rowHeight: ROW, total, color });
    reset.disabled = zoom === tree;
    if (!box.querySelector(`[data-id="${idOf.get(focused)}"]`)) focused = zoom;
    setRoving();
    applySearch();
  };
  const g = (n: FlameNode) => box.querySelector<SVGGElement>(`g[data-id="${idOf.get(n)}"]`);
  const setRoving = () => {
    box.querySelectorAll('g.fr[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', '-1'));
    g(focused)?.setAttribute('tabindex', '0');
  };
  const describe = (n: FlameNode) => {
    const p = parent.get(n);
    const owner = ownerLabel(n.owner);
    detail.textContent = n === tree
      ? `All slow requests: ${total}. Click a frame or press Enter on it to zoom.`
      : `${n.name}${owner ? `  (${owner})` : ''}: ${n.value} ${n.value === 1 ? 'request' : 'requests'}, ${fmtPct((n.value / total) * 100)} of all${p && p !== tree ? `, ${fmtPct((n.value / p.value) * 100)} of ${p.name}` : ''}.`;
  };
  const applySearch = () => {
    const svg = box.querySelector('svg');
    if (!svg) return;
    const q = query.trim().toLowerCase();
    svg.classList.toggle('searching', q !== '');
    if (!q) {
      match.textContent = '';
      return;
    }
    const hit = (n: FlameNode) => n.name.toLowerCase().includes(q) || n.owner.toLowerCase().includes(q);
    let matched = 0;
    const stack: [FlameNode, boolean][] = [[tree, false]];
    for (let top = stack.pop(); top; top = stack.pop()) {
      const [n, covered] = top;
      const h = n !== tree && hit(n);
      if (h && !covered) matched += n.value;
      for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i]!, covered || h]);
    }
    box.querySelectorAll<SVGGElement>('g.fr').forEach((el) => {
      const n = nodes[Number(el.getAttribute('data-id'))];
      el.classList.toggle('m', n !== undefined && n !== tree && hit(n));
    });
    match.textContent = `${fmtPct((matched / total) * 100)} of slow requests pass through a matching frame.`;
  };
  const nodeOf = (el: EventTarget | null) => {
    const fr = (el as Element | null)?.closest?.('g.fr');
    return fr ? nodes[Number(fr.getAttribute('data-id'))] : undefined;
  };
  const zoomTo = (n: FlameNode) => {
    zoom = n.children.length || n === tree ? n : parent.get(n) ?? tree;
    focused = n;
    render();
    g(focused)?.focus();
    describe(focused);
  };
  const move = (n: FlameNode | undefined) => {
    if (!n || !g(n)) return;
    focused = n;
    setRoving();
    g(n)!.focus();
  };
  const sibling = (n: FlameNode, dir: 1 | -1) => {
    const p = parent.get(n);
    if (!p) return undefined;
    const sibs = p.children.filter((c) => g(c));
    return sibs[sibs.indexOf(n) + dir];
  };

  const onClick = (e: Event) => {
    const n = nodeOf(e.target);
    if (n) zoomTo(n === zoom && n !== tree ? parent.get(n) ?? tree : n);
  };
  const onOver = (e: Event) => {
    const n = nodeOf(e.target);
    if (n) describe(n);
  };
  const onKey = (e: KeyboardEvent) => {
    const n = nodeOf(e.target);
    if (!n) return;
    let handled = true;
    switch (e.key) {
      case 'ArrowUp': move(parent.get(n)); break;
      case 'ArrowDown': move(n.children.find((c) => g(c))); break;
      case 'ArrowLeft': move(sibling(n, -1)); break;
      case 'ArrowRight': move(sibling(n, 1)); break;
      case 'Home': move(zoom); break;
      case 'Enter': case ' ': zoomTo(n); break;
      case 'Escape': if (zoom !== tree) zoomTo(parent.get(zoom) ?? tree); else handled = false; break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  };
  const onFocus = (e: Event) => {
    const n = nodeOf(e.target);
    if (n) {
      focused = n;
      describe(n);
    }
  };
  const onSearch = () => {
    query = search.value;
    highlightButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset['owner'] === query)));
    applySearch();
  };
  const onReset = () => zoomTo(tree);
  const onHighlight = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button.hl');
    if (!b) return;
    search.value = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset['owner'] ?? '';
    onSearch();
    if (search.value) sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };

  box.addEventListener('click', onClick);
  box.addEventListener('mouseover', onOver);
  box.addEventListener('keydown', onKey);
  box.addEventListener('focusin', onFocus);
  search.addEventListener('input', onSearch);
  reset.addEventListener('click', onReset);
  highlightButtons.forEach((b) => b.addEventListener('click', onHighlight));
  const ro = new ResizeObserver(() => {
    if (Math.abs(innerWidth(box) - width) > 1) render();
  });
  ro.observe(box);
  render();
  return () => {
    ro.disconnect();
    highlightButtons.forEach((b) => b.removeEventListener('click', onHighlight));
    search.removeEventListener('input', onSearch);
    reset.removeEventListener('click', onReset);
  };
}

function initTimeline(sec: HTMLElement): () => void {
  const data = JSON.parse(sec.querySelector('.timeline-data')!.textContent!) as { timeline: Timeline; owners: string[]; names: Record<string, string> };
  const box = sec.querySelector<HTMLElement>('.tl-box')!;
  const detail = sec.querySelector<HTMLElement>('.tl-detail')!;
  const color = ownerColors(data.owners);
  const tl = data.timeline;
  let width = 0;
  const render = () => {
    width = innerWidth(box);
    box.innerHTML = timelineSvg(tl, color, width, width < 600 ? 140 : 168);
  };
  const onOver = (e: Event) => {
    const gEl = (e.target as Element).closest?.('g.tb');
    if (!gEl) return;
    const i = Number(gEl.getAttribute('data-i'));
    const parts = tl.byCulprit
      .map((s) => ({ k: s.key, v: s.counts[i] ?? 0 }))
      .filter((p) => p.v > 0)
      .map((p) => `${p.k === 'other' ? 'Other' : data.names[p.k] ?? p.k} ${p.v}`);
    const t = tl.buckets[i]!.replace('T', ' ');
    detail.textContent = `${t}: ${parts.join(', ')}`;
  };
  box.addEventListener('mouseover', onOver);
  const ro = new ResizeObserver(() => {
    if (Math.abs(innerWidth(box) - width) > 1) render();
  });
  ro.observe(box);
  render();
  return () => ro.disconnect();
}
