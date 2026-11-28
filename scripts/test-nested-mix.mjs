#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--root')) {
  throw new Error('Usage: node scripts/test-nested-mix.mjs [--root GAME_OR_REPOSITORY_DIRECTORY]');
}
const requested = args.length ? resolve(args[1]) : fileURLToPath(new URL('../', import.meta.url));
const gameRoot = [requested, join(requested, 'dist'), join(requested, 'public/play/cat-owl')]
  .find(candidate => existsSync(join(candidate, 'nested-mix.js')));
if (!gameRoot) throw new Error('Cannot find nested-mix.js in the game, dist, or public/play/cat-owl.');
const {
  MAX_NESTING, MAX_NAME_LENGTH, baseAnimal, compose, compositionIssue,
  randomComposition, nestedChoices, starterSources, visibleSignature,
} = await import(pathToFileURL(join(gameRoot, 'nested-mix.js')).href);
const { ANIMALS, LESSONS } = await import(pathToFileURL(join(gameRoot, 'game-data.js')).href);
const cat = baseAnimal('cat');
const owl = baseAnimal('owl');
const eagle = baseAnimal('eagle');

function seeded(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
}
function audit(node) {
  assert.ok(Object.isFrozen(node));
  assert.ok(Object.hasOwn(ANIMALS, node.head));
  assert.ok(Object.hasOwn(ANIMALS, node.body));
  assert.ok(node.name.length <= MAX_NAME_LENGTH);
  assert.ok(node.depth <= MAX_NESTING);
  if (node.kind === 'animal') {
    assert.equal(node.depth, 0);
    assert.equal(node.name, ANIMALS[node.animal].name);
    assert.equal(node.head, node.animal);
    assert.equal(node.body, node.animal);
    return;
  }
  assert.equal(node.kind, 'mix');
  audit(node.headSource); audit(node.bodySource);
  assert.equal(node.name, node.headSource.name + '头' + node.bodySource.name);
  assert.equal(node.depth, 1 + Math.max(node.headSource.depth, node.bodySource.depth));
  assert.equal(node.head, node.headSource.head);
  assert.equal(node.body, node.bodySource.body);
}
function balanced(depth, leaf) {
  if (depth === 0) return leaf;
  const child = balanced(depth - 1, leaf);
  return compose(child, child);
}

test('starter sources match the earlier pictures and keep source identity', () => {
  const sources = starterSources();
  assert.equal(sources.length, 9);
  assert.equal(new Set(sources.map(source => source.key)).size, sources.length);
  assert.ok(Object.isFrozen(sources));
  for (const source of sources) {
    const lesson = LESSONS[source.round - 1];
    assert.equal(source.name, lesson.answer);
    assert.equal(source.head, lesson.head);
    assert.equal(source.body, lesson.body);
    assert.equal(source.depth, source.round < 4 ? 0 : 1);
    assert.ok(source.label.includes(source.name));
    audit(source);
  }
});

test('round 11 and 12 style combinations preserve full names and a single physical head/body', () => {
  const from = round => starterSources().find(source => source.round === round);
  const round11 = compose(from(4), from(6));
  assert.equal(round11.name, '鹰头猫头鹰头猫头鹰');
  assert.equal(round11.head, 'eagle');
  assert.equal(round11.body, 'owl');
  assert.equal(round11.depth, 2);
  assert.equal(round11.headSource, from(4));
  const round12 = compose(from(5), from(7));
  assert.equal(round12.name, '猫头猫头鹰头猫头鹰头猫');
  assert.equal(round12.head, 'cat');
  assert.equal(round12.body, 'cat');
  assert.equal(round12.depth, 2);
  assert.notEqual(round12.name, '猫', 'physical similarity does not discard the source names');
  const crossed = compose(round11, round12);
  assert.equal(crossed.depth, 3);
  assert.equal(crossed.name, round11.name + '头' + round12.name);
  assert.equal(crossed.head, 'eagle');
  assert.equal(crossed.body, 'cat');
  audit(crossed);
  const swapped = compose(round12, round11);
  assert.equal(swapped.head, 'cat');
  assert.equal(swapped.body, 'owl');
  assert.notEqual(swapped.name, crossed.name);
});

test('five layers work on either side; a sixth layer is rejected without changing sources', () => {
  assert.equal(MAX_NESTING, 5);
  let left = cat;
  let right = owl;
  for (let depth = 1; depth <= MAX_NESTING; depth++) {
    left = compose(left, owl);
    right = compose(eagle, right);
    assert.equal(left.depth, depth);
    assert.equal(right.depth, depth);
    audit(left); audit(right);
  }
  const before = left.name;
  assert.equal(compositionIssue(left, cat), 'depth');
  assert.equal(compositionIssue(cat, right), 'depth');
  assert.throws(() => compose(left, cat), error => error instanceof RangeError && error.code === 'depth');
  assert.throws(() => compose(cat, right), error => error instanceof RangeError && error.code === 'depth');
  assert.equal(left.name, before);
  assert.equal(left.depth, 5);
});

test('the character budget stops exponential name growth without truncating valid names', () => {
  assert.equal(MAX_NAME_LENGTH, 33);
  const source = balanced(3, owl);
  assert.equal(source.name.length, 31);
  const boundary = compose(source, cat);
  assert.equal(boundary.name.length, MAX_NAME_LENGTH);
  assert.equal(boundary.depth, 4);
  assert.equal(compositionIssue(source, cat), null);
  assert.equal(compositionIssue(source, owl), 'length');
  assert.throws(() => compose(source, owl), error => error instanceof RangeError && error.code === 'length');
  assert.equal(source.name.length, 31);
  assert.equal(boundary.name, source.name + '头猫');
});

test('random levels stay exact and bounded, cross both sides, and offer three unambiguous names', () => {
  const visibleHeads = new Set();
  const visibleBodies = new Set();
  const crossedLevels = new Set();
  let deepHead = false;
  let deepBody = false;
  for (let depth = 1; depth <= MAX_NESTING; depth++) {
    for (let seed = 1; seed <= 96; seed++) {
      const rng = seeded(seed * 7919 + depth);
      const tree = randomComposition(depth, { rng });
      audit(tree);
      assert.equal(tree.depth, depth);
      visibleHeads.add(tree.head); visibleBodies.add(tree.body);
      if (tree.headSource.depth && tree.bodySource.depth) crossedLevels.add(depth);
      if (tree.headSource.depth > tree.bodySource.depth) deepHead = true;
      if (tree.bodySource.depth > tree.headSource.depth) deepBody = true;
      const choices = nestedChoices(tree, { rng });
      assert.equal(choices.length, 3);
      assert.equal(new Set(choices).size, 3);
      assert.equal(choices.filter(name => name === tree.name).length, 1);
      assert.ok(choices.every(name => typeof name === 'string' && name.length <= MAX_NAME_LENGTH));
    }
  }
  assert.deepEqual([...visibleHeads].sort(), ['cat', 'eagle', 'owl']);
  assert.deepEqual([...visibleBodies].sort(), ['cat', 'eagle', 'owl']);
  assert.deepEqual([...crossedLevels].sort(), [2, 3, 4, 5]);
  assert.ok(deepHead && deepBody);
});

test('structurally different trees with the same visible cards are treated as repeats', () => {
  const first = randomComposition(3, { rng: () => 0 });
  const alternateHead = compose(cat, compose(cat, cat));
  const alternate = compose(alternateHead, cat);
  assert.notEqual(first.key, alternate.key);
  assert.equal(visibleSignature(first), visibleSignature(alternate));
  let calls = 0;
  const next = randomComposition(3, { previousTree: alternate, rng: () => { calls++; return 0; } });
  assert.notEqual(visibleSignature(next), visibleSignature(alternate));
  assert.equal(next.depth, 3);
  assert.ok(calls < 2000, 'constant RNG must reach a bounded deterministic fallback');
  audit(next);
  const byKey = randomComposition(3, { previousKey: first.key, rng: () => 0 });
  assert.notEqual(byKey.key, first.key);
  assert.notEqual(visibleSignature(byKey), visibleSignature(first));
});

test('source reassociation can share a flat answer and never creates duplicate choices', () => {
  const left = compose(compose(cat, eagle), cat);
  const right = compose(cat, compose(eagle, cat));
  assert.equal(left.name, right.name);
  assert.equal(left.head, right.head);
  assert.equal(left.body, right.body);
  assert.notEqual(left.key, right.key);
  assert.notEqual(visibleSignature(left), visibleSignature(right), 'different immediate cards remain visibly different');
  for (const tree of [left, right, compose(cat, eagle), compose(owl, owl), compose(cat, cat)]) {
    const choices = nestedChoices(tree, { rng: () => 0 });
    assert.equal(new Set(choices).size, 3);
    assert.equal(choices.filter(name => name === tree.name).length, 1);
  }
});

test('invalid trees cannot fake physical parts or depth, while valid copies can be reused', () => {
  assert.throws(() => baseAnimal('dog'), RangeError);
  assert.throws(() => compose({ ...cat, head: 'owl' }, eagle), TypeError);
  const loop = { kind: 'mix', bodySource: cat };
  loop.headSource = loop;
  assert.throws(() => compose(loop, cat), /cycle/);
  const original = compose(compose(cat, owl), compose(eagle, cat));
  const copied = JSON.parse(JSON.stringify(original));
  const extended = compose(copied, eagle);
  assert.equal(extended.depth, 3);
  assert.equal(extended.head, original.head);
  assert.equal(extended.body, 'eagle');
  audit(extended);
  for (const invalid of [0, 6, 1.5, NaN, '2']) assert.throws(() => randomComposition(invalid), RangeError);
  assert.throws(() => randomComposition(2, { rng: () => NaN }), RangeError);
  assert.throws(() => randomComposition(2, { rng: () => 1 }), RangeError);
});
