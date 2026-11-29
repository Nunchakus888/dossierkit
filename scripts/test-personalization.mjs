#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--root')) {
  throw new Error('Usage: node scripts/test-personalization.mjs [--root GAME_OR_REPOSITORY_DIRECTORY]');
}
const requested = args.length ? resolve(args[1]) : fileURLToPath(new URL('../', import.meta.url));
const gameRoot = [requested, join(requested, 'dist'), join(requested, 'public/play/cat-owl')]
  .find(candidate => existsSync(join(candidate, 'personalization.js')));
if (!gameRoot) throw new Error('Cannot find personalization.js in the game, dist, or public/play/cat-owl.');
const {
  MAX_PLAYER_NAME_LENGTH, normalizePlayerName, readPersonalization,
  buildPersonalizationURL, personalizationCopy,
} = await import(pathToFileURL(join(gameRoot, 'personalization.js')).href);

const generic = { name: '', spokenName: '', voiceMode: 'natural' };
const link = 'https://sunionpeaks.pages.dev/play/cat-owl/';

test('plain, empty, or unrelated links always open the unnamed generic game', () => {
  for (const query of ['', '?', '?name=', '?name=%20%20', '?campaign=family', '?say=常安&voice=personal']) {
    const profile = readPersonalization(query);
    assert.deepEqual(profile, generic);
    assert.ok(Object.isFrozen(profile));
    assert.equal(personalizationCopy(profile).title, '动物猜猜猜');
    assert.equal(personalizationCopy(profile).address, '');
  }
  assert.deepEqual(readPersonalization(null), generic);
});

test('Chinese, Latin, accented, and international names survive URL decoding and normalization', () => {
  for (const [raw, expected] of [
    ['米奇', '米奇'], ['  小  安  ', '小 安'], ['Mary Jane', 'Mary Jane'],
    ['Jose\u0301', 'José'], ["O'Neil", "O'Neil"], ['D’Arcy', 'D’Arcy'],
    ['阿布·小米', '阿布·小米'], ['Jean-Luc', 'Jean-Luc'], ['A\u00a0\u3000B', 'A B'],
    ['𠮷野', '𠮷野'], ['探险家2号', '探险家2号'],
  ]) {
    assert.equal(normalizePlayerName(raw), expected);
    assert.equal(readPersonalization(`?name=${encodeURIComponent(raw)}`).name, expected);
  }
  assert.equal(readPersonalization('?name=Mary+Jane').name, 'Mary Jane');
});

test('unsafe, invisible, malformed, punctuation-only and overlong names fall back without truncation', () => {
  const invalid = [
    '<img src=x onerror=alert(1)>', '<script>', 'A&B', '小/安', '小\\安',
    '小\u0000安', '小\n安', '\t小安', '小\u007f安', '小\u0085安',
    '小\u200b安', '小\u200d安', '小\u202e安', '小\ufeff安', '小\u2028安',
    '小\u034f安', '小\ufe0f安', '\ud800', '---', '···', "''", '\u0301',
    '小'.repeat(MAX_PLAYER_NAME_LENGTH + 1), '𠮷'.repeat(MAX_PLAYER_NAME_LENGTH + 1),
  ];
  for (const raw of invalid) {
    assert.equal(normalizePlayerName(raw), '', JSON.stringify(raw));
    if (!/[\ud800-\udfff]/u.test(raw)) {
      assert.deepEqual(readPersonalization(`?name=${encodeURIComponent(raw)}&say=小安&voice=personal`), generic);
    }
  }
  for (const raw of [null, undefined, 123, {}, []]) assert.equal(normalizePlayerName(raw), '');
  assert.deepEqual(readPersonalization('?name=%E0%A4%A'), generic);
  assert.equal(normalizePlayerName('𠮷'.repeat(MAX_PLAYER_NAME_LENGTH)), '𠮷'.repeat(MAX_PLAYER_NAME_LENGTH));
});

test('spoken names and personal readout require a valid display name', () => {
  assert.deepEqual(readPersonalization('?name=长安&say=常安&voice=personal'), {
    name: '长安', spokenName: '常安', voiceMode: 'personal',
  });
  assert.deepEqual(readPersonalization('?name=米奇'), {
    name: '米奇', spokenName: '米奇', voiceMode: 'natural',
  });
  for (const say of ['', '%20', '%3Cscript%3E']) {
    assert.equal(readPersonalization(`?name=长安&say=${say}`).spokenName, '长安');
  }
  for (const voice of ['natural', 'unknown', 'PERSONAL', '']) {
    assert.equal(readPersonalization(`?name=长安&voice=${voice}`).voiceMode, 'natural');
  }
  assert.deepEqual(readPersonalization('?name=&say=常安&voice=personal'), generic);
});

test('generated links round-trip, keep unrelated parameters, and remove duplicate identity keys', () => {
  const built = buildPersonalizationURL(`${link}?from=family&name=旧名字&name=重复&say=旧读音&voice=other#play`, {
    name: ' 长安 ', spokenName: '常安', voiceMode: 'personal',
  });
  const result = new URL(built);
  assert.deepEqual(readPersonalization(result.search), { name: '长安', spokenName: '常安', voiceMode: 'personal' });
  assert.equal(result.searchParams.get('from'), 'family');
  assert.deepEqual(result.searchParams.getAll('name'), ['长安']);
  assert.equal(result.hash, '#play');
  assert.equal(result.origin, new URL(link).origin);
  assert.equal(result.pathname, new URL(link).pathname);

  const natural = new URL(buildPersonalizationURL(built, { name: '米奇', spokenName: '米奇' }));
  assert.equal(natural.searchParams.get('name'), '米奇');
  assert.equal(natural.searchParams.has('say'), false);
  assert.equal(natural.searchParams.has('voice'), false);
  assert.equal(natural.searchParams.get('from'), 'family');
});

test('clearing a name produces a generic link and never leaves a spoken name behind', () => {
  for (const name of ['', '  ', '<script>', '小'.repeat(MAX_PLAYER_NAME_LENGTH + 1)]) {
    const result = new URL(buildPersonalizationURL(`${link}?name=米奇&say=米琪&voice=personal&from=family`, {
      name, spokenName: '常安', voiceMode: 'personal',
    }));
    assert.deepEqual(readPersonalization(result.search), generic);
    for (const key of ['name', 'say', 'voice']) assert.equal(result.searchParams.has(key), false);
    assert.equal(result.searchParams.get('from'), 'family');
  }
  assert.equal(buildPersonalizationURL(link), link);
  for (const url of ['/relative', 'not a URL', 'javascript:alert(1)', 'data:text/html,test']) {
    assert.throws(() => buildPersonalizationURL(url, { name: '米奇' }), TypeError);
  }
});

test('all personalized copy uses the current validated identity', () => {
  const copy = personalizationCopy(readPersonalization('?name=小米'));
  assert.deepEqual(copy, {
    title: '小米猜猜猜', subtitle: '小米的专属小游戏', eyebrow: '给好奇的小米',
    greeting: '小米，准备好了吗？', address: '小米，',
  });
  assert.ok(Object.isFrozen(copy));
  assert.deepEqual(personalizationCopy({ name: '<script>' }), personalizationCopy());
  assert.equal(personalizationCopy().greeting, '准备好了吗？');
});
