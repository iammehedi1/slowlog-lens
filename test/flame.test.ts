import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFlameTree, fitLabel, indexTree, layoutFlame, treeDepth } from '../src/core/flame.ts';
import { packTree, unpackTree } from '../src/core/render/charts.ts';

test('deep flame trees do not overflow the call stack', () => {
  const depth = 12_000;
  const stack = Array.from({ length: depth }, (_, i) => `f${i}`).join(';');
  const tree = buildFlameTree([[stack, 1]]);
  assert.equal(tree.value, 1);
  assert.equal(treeDepth(tree), depth + 1);
  assert.equal(indexTree(tree).nodes.length, depth + 1);
  assert.equal(layoutFlame(tree, { width: 1200 }).length, depth + 1);
  const packed = packTree(tree);
  const round = unpackTree(packed);
  assert.equal(round.value, 1);
  assert.equal(treeDepth(round), depth + 1);
  assert.equal(round.children[0]!.name, 'f0');
});

test('fitLabel does not split a surrogate pair', () => {
  assert.equal(fitLabel('a😀bc', 12, 4), 'a😀…');
});
