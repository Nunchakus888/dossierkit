#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--root')) throw new Error('Usage: node scripts/test-word-builder.mjs [--root GAME_OR_REPOSITORY_DIRECTORY]');
const requested = args.length ? resolve(args[1]) : fileURLToPath(new URL('../', import.meta.url));
const gameRoot = [requested, join(requested, 'dist'), join(requested, 'public/play/cat-owl')]
  .find(candidate => existsSync(join(candidate, 'word-builder.js')));
if (!gameRoot) throw new Error('Cannot find word-builder.js in the requested game directory.');
const {
  ROOT_WORDS, lessonRoots, nestedRoots, createWordBuilder, placeWord, removeWord,
  moveWord, clearWords, assembledName, canSubmit, isWordAnswer,
} = await import(pathToFileURL(join(gameRoot, 'word-builder.js')).href);
const { LESSONS } = await import(pathToFileURL(join(gameRoot, 'game-data.js')).href);
const { baseAnimal, compose, randomComposition, MAX_NESTING } = await import(pathToFileURL(join(gameRoot, 'nested-mix.js')).href);

function seeded(seed) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 0x100000000; };
}
function solve(builder, tokens) {
  for (const text of tokens) {
    const word = builder.bank.find(word => word.text === text && !builder.selected.includes(word.id));
    assert.ok(word, `Missing root ${text}`);
    builder = placeWord(builder, word.id);
  }
  return builder;
}
const sorted = words => [...words].sort();

test('all twelve zero-to-two-layer lessons use exact single-character tiles', () => {
  const expected = [
    ['猫'], ['猫', '头', '鹰'], ['鹰'], ['鹰', '头', '猫'], ['猫', '头', '猫', '头', '鹰'],
    ['鹰', '头', '猫', '头', '鹰'], ['猫', '头', '鹰', '头', '猫'], ['猫', '头', '鹰', '头', '鹰'],
    ['猫', '头', '鹰', '头', '猫', '头', '鹰'], ['猫'],
    ['鹰', '头', '猫', '头', '鹰', '头', '猫', '头', '鹰'],
    ['猫', '头', '猫', '头', '鹰', '头', '猫', '头', '鹰', '头', '猫'],
  ];
  assert.equal(LESSONS.length, expected.length);
  for (const [index, lesson] of LESSONS.entries()) {
    const tokens = lessonRoots(lesson);
    assert.deepEqual(tokens, expected[index]);
    assert.equal(tokens.join(''), lesson.answer);
    assert.ok(Object.isFrozen(tokens));
    const builder = createWordBuilder(tokens, { rng: seeded(index) });
    assert.deepEqual(sorted(builder.bank.map(word => word.text)), sorted(tokens));
    assert.equal(builder.bank.length, tokens.length);
    assert.equal(new Set(builder.bank.map(word => word.id)).size, tokens.length);
    assert.equal(isWordAnswer(solve(builder, tokens), lesson.answer), true);
  }
});

test('the two-to-three-layer boundary changes the whole bank while preserving actual owl sources', () => {
  const owl = baseAnimal('owl');
  const imaginary = compose(baseAnimal('cat'), baseAnimal('eagle'));
  assert.equal(owl.name, imaginary.name);
  assert.deepEqual(nestedRoots(owl), ['猫', '头', '鹰']);
  assert.deepEqual(nestedRoots(imaginary), ['猫', '头', '鹰']);
  const outer = compose(imaginary, owl);
  assert.equal(outer.depth, 2);
  assert.deepEqual(nestedRoots(outer), ['猫', '头', '鹰', '头', '猫', '头', '鹰']);
  assert.equal(nestedRoots(outer).join(''), outer.name);

  const three = compose(outer, owl);
  const four = compose(owl, three);
  const five = compose(four, baseAnimal('cat'));
  const cases = [
    [three, 3, ['猫', '头', '鹰', '头', '猫头鹰', '头', '猫头鹰']],
    [four, 4, ['猫头鹰', '头', '猫', '头', '鹰', '头', '猫头鹰', '头', '猫头鹰']],
    [five, 5, ['猫头鹰', '头', '猫', '头', '鹰', '头', '猫头鹰', '头', '猫头鹰', '头', '猫']],
  ];
  for (const [tree, depth, expected] of cases) {
    assert.equal(tree.depth, depth);
    assert.deepEqual(nestedRoots(tree), expected, 'all real owl leaves use whole tiles, including leaves on shallow branches');
    assert.equal(expected.join(''), tree.name);
    assert.ok(expected.length < tree.name.length);
  }
});

test('a lesson sourced from two earlier layers uses compact roots at its third layer', () => {
  const source = LESSONS[10], owl = LESSONS[1];
  const three = {
    id: 'test-third-layer', answer: `${source.answer}头${owl.answer}`,
    sources: { head: { id: source.id, name: source.answer }, body: { id: owl.id, name: owl.answer } },
  };
  assert.deepEqual(lessonRoots(three, [...LESSONS, three]), ['鹰', '头', '猫', '头', '鹰', '头', '猫头鹰', '头', '猫头鹰']);
  assert.deepEqual(lessonRoots(source), ['鹰', '头', '猫', '头', '鹰', '头', '猫', '头', '鹰'], 'reading a deeper lesson does not change the original two-layer bank');
});

test('one-to-five-layer random trees keep exact multiplicities under the whole-question policy', () => {
  function inspect(node) {
    if (node.kind === 'animal') return { leaves: 1, joins: 0, owls: node.animal === 'owl' ? 1 : 0 };
    const head = inspect(node.headSource), body = inspect(node.bodySource);
    return { leaves: head.leaves + body.leaves, joins: head.joins + body.joins + 1, owls: head.owls + body.owls };
  }
  for (let depth = 1; depth <= MAX_NESTING; depth++) {
    for (let seed = 0; seed < 30; seed++) {
      const tree = randomComposition(depth, { rng: seeded(seed) });
      const tokens = nestedRoots(tree);
      const count = inspect(tree);
      if (depth <= 2) {
        assert.deepEqual(tokens, [...tree.name]);
        assert.equal(tokens.length, count.leaves + count.joins + count.owls * 2);
        assert.equal(tokens.filter(word => word === '猫头鹰').length, 0);
        assert.equal(tokens.filter(word => word === '头').length, count.joins + count.owls);
      } else {
        assert.equal(tokens.length, count.leaves + count.joins);
        assert.equal(tokens.filter(word => word === '猫头鹰').length, count.owls);
        assert.equal(tokens.filter(word => word === '头').length, count.joins);
      }
      assert.equal(tokens.join(''), tree.name);
      assert.ok(tokens.every(word => ROOT_WORDS.includes(word)));
      assert.ok(tokens.length <= 33);
      assert.equal(isWordAnswer(solve(createWordBuilder(tokens, { rng: seeded(seed + 90) }), tokens), tree.name), true);
    }
  }
});

test('duplicate occurrences are independently consumed and can be returned, inserted and moved', () => {
  const tokens = ['猫头鹰', '头', '猫头鹰'];
  const original = createWordBuilder(tokens, { rng: () => 0 });
  const owls = original.bank.filter(word => word.text === '猫头鹰');
  const connector = original.bank.find(word => word.text === '头');
  assert.notEqual(owls[0].id, owls[1].id);
  let builder = placeWord(original, owls[0].id);
  assert.equal(placeWord(builder, owls[0].id), builder);
  assert.deepEqual(original.selected, []);
  builder = placeWord(builder, owls[1].id);
  assert.equal(canSubmit(builder), false);
  assert.equal(assembledName(builder), '猫头鹰猫头鹰');
  builder = placeWord(builder, connector.id, 1);
  assert.equal(isWordAnswer(builder, tokens.join('')), true);
  builder = removeWord(builder, owls[0].id);
  assert.equal(canSubmit(builder), false);
  builder = placeWord(builder, owls[0].id);
  assert.equal(isWordAnswer(builder, tokens.join('')), false);
  builder = moveWord(builder, owls[0].id, -2);
  assert.equal(isWordAnswer(builder, tokens.join('')), true);
  assert.equal(moveWord(builder, owls[0].id, -1), builder);
  const cleared = clearWords(builder);
  assert.equal(cleared.bank, builder.bank);
  assert.deepEqual(cleared.selected, []);
  assert.equal(clearWords(cleared), cleared);
  assert.equal(assembledName(cleared), '');
  assert.ok(Object.isFrozen(builder) && Object.isFrozen(builder.selected) && Object.isFrozen(builder.bank));
  assert.ok(builder.bank.every(Object.isFrozen));
});

test('complete visible names are checked by spelling, while incomplete or forged selections cannot pass', () => {
  const builder = createWordBuilder(['猫头鹰', '头', '猫头鹰']);
  const owls = builder.bank.filter(word => word.text === '猫头鹰');
  const connector = builder.bank.find(word => word.text === '头');
  let reverseCopies = placeWord(builder, owls[1].id);
  reverseCopies = placeWord(reverseCopies, connector.id);
  reverseCopies = placeWord(reverseCopies, owls[0].id);
  assert.equal(isWordAnswer(reverseCopies, '猫头鹰头猫头鹰'), true);
  assert.equal(isWordAnswer(placeWord(builder, owls[0].id), '猫头鹰'), false);
  for (const selected of [[owls[0].id, connector.id, owls[0].id], [owls[0].id, connector.id, 'unknown'], [...reverseCopies.selected, 'unknown']]) {
    const forged = { bank: builder.bank, selected };
    assert.equal(canSubmit(forged), false);
    assert.equal(isWordAnswer(forged, '猫头鹰头猫头鹰'), false);
    assert.equal(assembledName(forged), '');
  }
  for (const id of [null, undefined, 0, 'unknown']) {
    assert.equal(placeWord(builder, id), builder);
    assert.equal(removeWord(builder, id), builder);
    assert.equal(moveWord(builder, id, 1), builder);
  }
  for (const at of [-1, 1, 0.5, Infinity]) assert.equal(placeWord(builder, owls[0].id, at), builder);
  assert.equal(canSubmit({ bank: [{ id: 'w0', text: '猫' }], selected: Array(1) }), false);
  const external = { bank: [{ id: 'w0', text: '猫' }], selected: [] };
  const immutable = placeWord(external, 'w0');
  external.bank[0].text = '鹰';
  assert.equal(isWordAnswer(immutable, '猫'), true, 'accepted copied banks cannot mutate a later builder');
});

test('shuffle keeps exact multiplicities and avoids revealing the answer even with a fixed rng', () => {
  const tokens = ['猫', '头', '猫头鹰', '头', '猫'];
  for (const value of [0, 0.5, 0.999999]) {
    let calls = 0;
    const builder = createWordBuilder(tokens, { rng: () => { calls++; return value; } });
    assert.ok(calls <= tokens.length - 1);
    assert.deepEqual(sorted(builder.bank.map(word => word.text)), sorted(tokens));
    assert.notEqual(builder.bank.map(word => word.text).join(''), tokens.join(''));
    assert.deepEqual(builder.bank.map(word => word.id), ['w0', 'w1', 'w2', 'w3', 'w4']);
  }
  assert.equal(createWordBuilder(['猫']).bank.length, 1);
  assert.deepEqual(createWordBuilder(['猫', '猫'], { rng: () => 0 }).bank.map(word => word.text), ['猫', '猫']);
  for (const value of [-1, 1, NaN, Infinity, '0.5']) assert.throws(() => createWordBuilder(['猫', '鹰'], { rng: () => value }), RangeError);
});

test('malformed roots, mismatched metadata, missing sources, cycles and excess depth fail explicitly', () => {
  for (const tokens of [null, [], Array(1), ['狗'], ['猫头猫'], ['猫', undefined], Array(34).fill('猫'), Array(12).fill('猫头鹰')]) {
    assert.throws(() => createWordBuilder(tokens));
  }
  assert.throws(() => lessonRoots({ ...LESSONS[0], answer: '鹰' }));
  assert.throws(() => lessonRoots({ ...LESSONS[10], sources: { head: { id: 'missing', name: '猫' }, body: LESSONS[10].sources.body } }));
  const cyclicLesson = { id: 'loop', answer: '猫', sources: { head: { id: 'loop', name: '猫' }, body: { id: LESSONS[0].id, name: '猫' } } };
  assert.throws(() => lessonRoots(cyclicLesson, [cyclicLesson, LESSONS[0]]), /cycle/);
  const cat = baseAnimal('cat'), eagle = baseAnimal('eagle');
  const mix = compose(cat, eagle);
  for (const tree of [{ ...cat, name: '鹰' }, { ...mix, head: 'owl' }, { ...mix, depth: 0 }, { kind: 'animal', animal: 'dog', name: '狗' }]) assert.throws(() => nestedRoots(tree));
  const cyclic = { kind: 'mix', name: '猫', headSource: cat }; cyclic.bodySource = cyclic;
  assert.throws(() => nestedRoots(cyclic), /cycle/);
  let over = cat;
  for (let depth = 1; depth <= MAX_NESTING + 1; depth++) over = { kind: 'mix', headSource: over, bodySource: cat, name: `${over.name}头猫` };
  assert.throws(() => nestedRoots(over), /nesting/);
});
