#!/usr/bin/env node
/**
 * Offline interaction/data regression tests. No browser, network or dependencies.
 * Run from either repository layout:
 *   node scripts/test-cat-owl-game.mjs
 *   node scripts/test-cat-owl-game.mjs --root dist
 *   node scripts/test-cat-owl-game.mjs --root public/play/cat-owl
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import vm from 'node:vm';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--root')) {
  throw new Error('Usage: node scripts/test-cat-owl-game.mjs [--root GAME_OR_REPOSITORY_DIRECTORY]');
}
const requestedRoot = args.length ? resolve(args[1]) : fileURLToPath(new URL('../', import.meta.url));
const gameRoot = [requestedRoot, join(requestedRoot, 'dist'), join(requestedRoot, 'public/play/cat-owl')]
  .find(candidate => existsSync(join(candidate, 'app.js')) && existsSync(join(candidate, 'game-data.js')));
if (!gameRoot) throw new Error('Cannot find app.js and game-data.js under the requested root, dist, or public/play/cat-owl.');
const [animals, data, voice, manifest, english, englishManifest, nested, personalizationModule, wordModule] = await Promise.all(
  ['animals.js', 'game-data.js', 'voice-lines.js', 'voice-manifest.js', 'english-data.js', 'english-voice-manifest.js', 'nested-mix.js', 'personalization.js', 'word-builder.js'].map(file => import(pathToFileURL(join(gameRoot, file)).href)),
);
const { animalSVG } = animals;
const { ANIMALS, LESSONS, BONUS, makeName, explainMix } = data;
const { SPEECH, RECORDED_GREETINGS, QUIZ_SPEECH: VOICE_QUIZ_SPEECH, bonusSpeech } = voice;
const { VOICE_MANIFEST } = manifest;
const { ENGLISH_WORDS, englishSpeechLines } = english;
const { ENGLISH_VOICE_MANIFEST } = englishManifest;
const { MAX_NESTING, MAX_NAME_LENGTH, baseAnimal, compose, randomComposition, starterSources, visibleSignature } = nested;
const { ROOT_WORDS, lessonRoots, nestedRoots, assembledName, canSubmit } = wordModule;
assert.equal(LESSONS.length, 12);
assert.equal(LESSONS[8].answer, '猫头鹰头猫头鹰');
assert.equal(LESSONS[9].id, 'back-to-cat');
assert.equal(LESSONS[9].answer, '猫');
assert.equal(LESSONS[10].answer, '鹰头猫头鹰头猫头鹰');
assert.equal(LESSONS[11].answer, '猫头猫头鹰头猫头鹰头猫');

const elements = new Map();
const spoken = [];
const saved = [];
const prepared = [];
const historyChanges = [];
const pageLocation = new URL('https://sunionpeaks.pages.dev/play/cat-owl/');
let playbackState;
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    innerHTML: '', textContent: '', hidden: false, open: false, title: '', value: '', checked: false,
    attributes: new Map(),
    listeners: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    setAttribute(name, value) { this.attributes.set(name, String(value)); },
    getAttribute(name) { return this.attributes.get(name) ?? null; },
    removeAttribute(name) { this.attributes.delete(name); },
    focus() {}, select() {}, showModal() { this.open = true; },
    close() { this.open = false; },
  });
  return elements.get(selector);
}
const context = vm.createContext({
  ANIMALS, LESSONS, BONUS, animalSVG, makeName, explainMix, SPEECH, RECORDED_GREETINGS, QUIZ_SPEECH: VOICE_QUIZ_SPEECH, bonusSpeech, VOICE_MANIFEST, ENGLISH_WORDS, englishSpeechLines, ENGLISH_VOICE_MANIFEST, ...nested, ...personalizationModule, ...wordModule,
  createNarrator: ({ onState }) => { playbackState = onState; return {
    stop() {}, retry() {}, prepare(lines) { prepared.push([...lines]); return Promise.resolve(); }, speak(text, options) { spoken.push({ text, options }); },
    info: () => ({ recordings: 1, voiceName: 'Test voice', deviceVoice: null }),
  }; },
  document: { querySelector: element, activeElement: null, addEventListener() {}, hidden: false, title: '' },
  localStorage: { getItem: () => '{}', setItem(key, value) { saved.push({ key, value }); } },
  window: {
    location: pageLocation,
    history: { replaceState(state, title, url) { historyChanges.push({ state, title, url }); pageLocation.href = new URL(url, pageLocation).href; } },
    matchMedia: () => ({ matches: true }), scrollTo() {}, addEventListener() {},
  },
  navigator: { clipboard: { writeText: async () => {} } },
  URL, URLSearchParams,
  setTimeout: () => 1, clearTimeout() {}, console,
});
const source = await readFile(join(gameRoot, 'app.js'), 'utf8');
vm.runInContext(source.replace(/^import .+;\s*$/gm, '') + '\n globalThis.TEST = { state, resetRound, quizHTML, mixHTML, homeHTML, finishHTML, completeAnswer, QUIZ_SPEECH, englishHTML, englishTestHTML, englishDoneHTML, setNestedTree, nestedPool, greetingRequest, applyPersonalization };', context);
const { state, resetRound, quizHTML, mixHTML, homeHTML, finishHTML, completeAnswer, QUIZ_SPEECH, englishHTML, englishTestHTML, englishDoneHTML, setNestedTree, nestedPool, greetingRequest, applyPersonalization } = context.TEST;
const click = (action, extra = {}) => elements.get('#app').listeners.click({ target: { closest: () => ({ disabled: false, dataset: { action, ...extra } }) } });
const count = (html, action) => [...html.matchAll(new RegExp(`data-action="${action}"`, 'g'))].length;
const noReveal = html => { assert.equal(count(html, 'reveal'), 0); assert.ok(!html.includes('class="answer-reveal"')); assert.equal(count(html, 'next'), 0); };
const noAnswers = html => {
  noReveal(html);
  assert.equal(count(html, 'answer'), 0, 'whole-name multiple-choice controls are retired');
  assert.equal(count(html, 'word-pick'), 0, 'root words wait for an explicit request');
  assert.equal(count(html, 'word-submit'), 0);
};
const builderFor = scope => scope === 'quiz' ? state.wordBuild : state.nestWordBuild;
const wordClick = (action, scope, wordId) => click(action, { scope, ...(wordId === undefined ? {} : { wordId }) });
function selectWords(scope, words) {
  for (const text of words) {
    const builder = builderFor(scope);
    const word = builder.bank.find(item => item.text === text && !builder.selected.includes(item.id));
    assert.ok(word, `missing required root occurrence ${text}`);
    wordClick('word-pick', scope, word.id);
  }
}
function assertExactBank(scope, expected) {
  const builder = builderFor(scope);
  assert.ok(builder);
  assert.deepEqual(builder.bank.map(word => word.text).sort(), [...expected].sort(), 'the bank contains exactly the required root occurrences');
  assert.equal(new Set(builder.bank.map(word => word.id)).size, expected.length, 'duplicate root words keep independent identities');
  assert.ok(builder.bank.every(word => ROOT_WORDS.includes(word.text)));
}
function wrongOrder(words) {
  const wrong = [...words];
  const other = wrong.findIndex(word => word !== wrong[0]);
  if (other < 0) return null;
  [wrong[0], wrong[other]] = [wrong[other], wrong[0]];
  assert.notEqual(wrong.join(''), words.join(''));
  return wrong;
}
function solveQuiz() {
  click('build');
  wordClick('word-clear', 'quiz');
  selectWords('quiz', lessonRoots(LESSONS[state.round]));
  wordClick('word-submit', 'quiz');
  assert.equal(state.answered, true);
}
let checks = 0;

for (let round = 0; round < LESSONS.length; round++) {
  state.mode = 'quiz'; state.round = round; state.completed = 0; state.sound = true; resetRound();
  const question = LESSONS[round];
  const expected = lessonRoots(question);
  const before = spoken.length;
  let html = quizHTML();
  noAnswers(html);
  assert.equal(state.wordBuild, null, 'a question does not even allocate its bank before the request');
  assert.equal(count(html, 'build'), 1);
  assert.equal(count(html, 'hint'), 1);
  assert.ok(html.includes('class="quiz-step is-current" aria-current="step"'));
  completeAnswer();
  for (const action of ['reveal', 'choices', 'answer']) click(action, { choice: '0' });
  wordClick('word-submit', 'quiz');
  wordClick('word-pick', 'quiz', 'w0');
  assert.equal(state.answered, false, 'hidden and legacy controls cannot complete a question');
  assert.equal(state.completed, 0);
  assert.equal(state.wordBuild, null);
  click('build');
  html = quizHTML();
  assert.equal(state.quizStage, 'build');
  assertExactBank('quiz', expected);
  assert.ok(state.wordBuild.bank.every(word => word.text.length === 1), 'the twelve zero-to-two-layer lessons all split owl into characters');
  assert.equal(state.wordBuild.bank.length, [...question.answer].length);
  assert.equal(count(html, 'word-pick'), expected.length);
  assert.equal(count(html, 'answer'), 0);
  noReveal(html);
  assert.ok(!html.includes('observation-hint'), 'opening word building does not reveal the hint');
  assert.ok(!html.includes('part-hint-game'));
  assert.equal(state.wordBuild.selected.length, 0);
  wordClick('word-submit', 'quiz');
  completeAnswer();
  assert.equal(state.answered, false, 'an incomplete answer cannot pass even through a forged submit');
  const first = state.wordBuild.bank.find(word => word.text === expected[0]);
  const beforeWrongScope = JSON.stringify(state.wordBuild);
  wordClick('word-pick', 'nested', first.id);
  assert.equal(JSON.stringify(state.wordBuild), beforeWrongScope, 'a nested control cannot edit the main answer');
  wordClick('word-pick', 'quiz', first.id);
  assert.equal(state.wordBuild.selected.length, 1);
  wordClick('word-pick', 'quiz', first.id);
  assert.equal(state.wordBuild.selected.length, 1, 'double tapping a root cannot use it twice');
  wordClick('word-pick', 'quiz', 'unknown-root');
  assert.equal(state.wordBuild.selected.length, 1);
  assert.equal(state.answered, false, 'the last tile never auto-submits');
  wordClick('word-return', 'quiz', first.id);
  assert.equal(state.wordBuild.selected.length, 0, 'a selected root can be returned to the bank');
  wordClick('word-return', 'quiz', first.id);
  assert.equal(state.wordBuild.selected.length, 0);
  const wrong = wrongOrder(expected);
  if (wrong) {
    selectWords('quiz', wrong);
    assert.equal(canSubmit(state.wordBuild), true);
    wordClick('word-submit', 'quiz');
    assert.equal(state.answered, false);
    assert.equal(state.completed, 0);
    assert.ok(state.feedback);
    assert.equal(state.wordBuild.selected.length, expected.length, 'a wrong order stays editable');
    assert.equal(assembledName(state.wordBuild), wrong.join(''));
    noReveal(quizHTML());
    wordClick('word-undo', 'quiz');
    assert.equal(state.wordBuild.selected.length, expected.length - 1);
    wordClick('word-submit', 'quiz');
    assert.equal(state.answered, false);
    wordClick('word-clear', 'quiz');
    assert.equal(state.wordBuild.selected.length, 0);
  }
  assert.ok(!spoken.slice(before).some(entry => entry.text === question.explanation), 'no explanation before a correct submit');
  selectWords('quiz', expected);
  assert.equal(state.answered, false);
  assert.equal(state.completed, 0);
  wordClick('word-submit', 'quiz');
  html = quizHTML();
  assert.equal(state.answered, true);
  assert.equal(state.completed, round + 1);
  assert.ok(html.includes('class="answer-reveal"'));
  assert.equal(count(html, 'next'), 1);
  assert.equal(count(html, 'word-pick'), 0);
  assert.equal(spoken.at(-1).text, question.explanation);
  const played = spoken.length;
  const savedAfterSolve = saved.length;
  for (const action of ['word-submit', 'word-clear', 'word-undo', 'word-pick']) wordClick(action, 'quiz', first.id);
  assert.equal(spoken.length, played, 'duplicate events cannot complete or narrate twice');
  assert.equal(saved.length, savedAfterSolve);
  checks++;
}

// Keyboard reordering edits existing roots without losing/duplicating them or
// submitting. Returning a root provides the equivalent touch interaction.
state.mode = 'quiz'; state.round = 4; state.completed = 0; resetRound();
click('build');
selectWords('quiz', lessonRoots(LESSONS[4]));
const orderedIds = [...state.wordBuild.selected];
const orderedBank = state.wordBuild.bank;
let preventedMove = false;
const arrow = key => element('#app').listeners.keydown({
  key, preventDefault() { preventedMove = true; },
  target: { closest: () => ({ dataset: { action: 'word-return', scope: 'quiz', wordId: orderedIds[0] } }) },
});
arrow('ArrowRight');
assert.equal(preventedMove, true);
assert.deepEqual([...state.wordBuild.selected], [orderedIds[1], orderedIds[0], ...orderedIds.slice(2)]);
assert.equal(state.wordBuild.bank, orderedBank);
assert.equal(state.answered, false);
arrow('ArrowLeft');
assert.deepEqual([...state.wordBuild.selected], orderedIds);
arrow('ArrowLeft');
assert.deepEqual([...state.wordBuild.selected], orderedIds, 'moving beyond the first slot is a no-op');
click('word-move', { scope: 'quiz', wordId: orderedIds[0], delta: '2' });
assert.deepEqual([...state.wordBuild.selected], orderedIds, 'forged multi-slot movements are rejected');

// Optional observation still helps identify parts without building the answer.
for (let round = 0; round < LESSONS.length; round++) {
  state.mode = 'quiz'; state.round = round; state.completed = 0; resetRound();
  const question = LESSONS[round];
  const before = spoken.length;
  const beforeSaved = saved.length;
  click('hint');
  let html = quizHTML();
  noAnswers(html);
  assert.equal(state.hintRequested, true);
  assert.equal(count(html, 'hint-part'), 3);
  assert.equal(count(html, 'build'), 1);
  assert.ok(html.indexOf('data-action="build"') < html.indexOf('part-hint-game'), 'optional part finding follows an available build control');
  assert.ok(html.includes(question.sources ? 'is-lit-head' : 'quiz-animal-focus-head'));
  const wrongHead = Object.keys(ANIMALS).find(id => id !== question.head);
  click('hint-part', { partKind: 'head', animal: wrongHead });
  assert.equal(state.hintStep, 'head');
  assert.equal(state.hintFeedback, QUIZ_SPEECH.retryHead);
  noAnswers(quizHTML());
  click('hint-part', { partKind: 'head', animal: question.head });
  assert.equal(state.hintStep, 'body');
  html = quizHTML();
  noAnswers(html);
  assert.equal(count(html, 'hint-part'), 3);
  assert.ok(html.includes(question.sources ? 'is-lit-body' : 'quiz-animal-focus-body'));
  assert.ok(html.includes('part-hint-art is-body'));
  click('hint-part', { partKind: 'head', animal: question.head });
  assert.equal(state.hintStep, 'body', 'stale head events cannot select the body');
  const wrongBody = Object.keys(ANIMALS).find(id => id !== question.body);
  click('hint-part', { partKind: 'body', animal: wrongBody });
  assert.equal(state.hintStep, 'body');
  assert.equal(state.hintFeedback, QUIZ_SPEECH.retryBody);
  click('hint-part', { partKind: 'body', animal: question.body });
  html = quizHTML();
  noAnswers(html);
  assert.equal(state.hintStep, 'done');
  assert.equal(count(html, 'hint-part'), 0);
  assert.ok(html.includes(question.sources ? QUIZ_SPEECH.sourceBothBuilt : QUIZ_SPEECH.bothBuilt));
  assert.equal(state.answered, false);
  assert.equal(state.completed, 0);
  assert.equal(saved.length, beforeSaved, 'finding parts never awards progress');
  assert.ok(!spoken.slice(before).some(entry => entry.text === question.answer || entry.text === question.explanation));
  if (question.answer.length > 3) assert.ok(!html.includes(question.answer), 'a solved clue never gives the complete mixed name');
  click('build');
  const builder = state.wordBuild;
  wordClick('word-pick', 'quiz', builder.bank[0].id);
  const beforeHintAgain = JSON.stringify(state.wordBuild);
  click('hint');
  noAnswers(quizHTML());
  assert.equal(state.hintStep, 'done');
  click('build');
  assert.equal(JSON.stringify(state.wordBuild), beforeHintAgain, 'visiting a hint preserves the bank and current answer');
  solveQuiz();
  click('next');
  if (round < LESSONS.length - 1) {
    assert.equal(state.round, round + 1);
    assert.equal(state.hintStep, 'head');
    assert.equal(state.hintRequested, false);
    assert.equal(state.hintFeedback, '');
    assert.equal(state.wordBuild, null, 'the next round has no stale roots');
    noAnswers(quizHTML());
  } else assert.equal(state.mode, 'finish');
  checks++;
}

// Hints remain optional both before and during part finding.
state.mode = 'quiz'; state.round = 4; state.completed = 0; resetRound();
click('hint'); click('build');
assert.equal(state.hintStep, 'head');
assertExactBank('quiz', lessonRoots(LESSONS[4]));
click('hint');
click('hint-part', { partKind: 'head', animal: 'cat' });
click('build');
assert.equal(state.hintStep, 'body');
click('hint');
noAnswers(quizHTML());
completeAnswer();
assert.equal(state.answered, false);
checks++;

assert.ok(homeHTML().includes('<span class="player-title">动物</span><em>猜猜猜</em>'));
assert.ok(!homeHTML().includes('米奇'));
for (const id of Object.keys(ANIMALS)) {
  assert.ok(homeHTML().includes(`data-head="${id}" data-body="${id}"`), 'all three real animals appear on the home screen');
  assert.ok(homeHTML().includes(`aria-label="听一听${ANIMALS[id].name}的名字"`));
}
assert.equal(count(homeHTML(), 'speak'), 3);
assert.ok(Object.hasOwn(VOICE_MANIFEST.clips, '鹰'));
for (const head of Object.keys(ANIMALS)) for (const body of Object.keys(ANIMALS)) {
  state.mode = 'mix'; state.head = head; state.body = body;
  const html = mixHTML();
  assert.equal(count(html, 'part'), 6);
  assert.ok(html.includes(makeName(head, body)));
  assert.equal(count(html, 'mix-speak'), 1);
  checks++;
}
console.log(`Passed ${checks} paths: 12 exact-root answers, 12 optional hint flows, skip/resume, and 9 basic mixer combinations.`);
console.log('Confirmed: no bank before an explicit request, no premature reveal, single-use repeated roots, edit/undo/clear, explicit submit, wrong-order retry, and three homepage animals.');

for (const round of [10, 11]) {
  state.mode = 'quiz'; state.round = round; state.completed = 10; resetRound();
  const q = LESSONS[round];
  for (const part of ['head', 'body']) {
    const source = q.sources[part];
    assert.equal(source.id, LESSONS[source.round - 1].id);
    assert.equal(source.name, LESSONS[source.round - 1].answer);
    assert.equal(q[part], source[part]);
  }
  assert.equal(q.answer, q.sources.head.name + '头' + q.sources.body.name);
  assert.equal(lessonRoots(q).length, round === 10 ? 9 : 11, 'two-layer source names are split into individual characters');
  assert.ok(lessonRoots(q).every(word => word.length === 1));
  let html = quizHTML();
  noAnswers(html);
  assert.ok(!html.includes(q.answer));
  assert.ok(!html.includes('name-parts'));
  assert.equal(count(html, 'source-part'), 2);
  assert.ok(html.includes(`data-source-round="${q.sources.head.round}"`));
  assert.ok(html.includes(`data-source-round="${q.sources.body.round}"`));
  const result = html.split('source-result-animal')[1].split('</svg>')[0];
  assert.ok(result.includes(`data-head="${q.head}" data-body="${q.body}"`));
  assert.equal((result.match(/class="animal-head"/g) || []).length, 1);
  assert.equal((result.match(/class="animal-body"/g) || []).length, 1);
  for (const stage of ['guess', 'hint', 'build']) {
    if (stage === 'hint') click('hint');
    if (stage === 'build') click('build');
    const bankBeforeFocus = JSON.stringify(state.wordBuild);
    for (const part of ['head', 'body']) {
      click('source-part', { sourcePart: part });
      assert.equal(state.quizStage, stage);
      assert.equal(state.answered, false);
      assert.equal(state.completed, 10);
      assert.equal(JSON.stringify(state.wordBuild), bankBeforeFocus);
      assert.ok(quizHTML().includes(`source-result is-lit-${part}`));
      if (stage !== 'build') noAnswers(quizHTML());
    }
  }
  assertExactBank('quiz', lessonRoots(q));
  solveQuiz();
  assert.ok(!quizHTML().includes('哈哈，是老朋友！'));
}
state.mode = 'quiz'; state.round = 9; resetRound();
solveQuiz();
assert.ok(quizHTML().includes('哈哈，是老朋友！'));
assert.ok(!quizHTML().includes('收下我的小星星'));
click('next');
assert.equal(state.round, 10);
assert.equal(state.mode, 'quiz');
assert.equal(state.sourceFocus, '');
console.log('Source rounds passed: exact 9/11-character banks, original source IDs, accurate single head/body, highlight-only interactions, and no early combined answer.');

assert.ok(homeHTML().includes('12 轮慢慢玩'));
assert.ok(finishHTML().includes('收获12颗好奇心小星星'));
assert.ok(finishHTML().includes('完成了 12 轮'));
console.log('Dynamic 12-round home, progress, and completion labels passed.');

// The English epilogue teaches the real animals, separate from name wordplay.
assert.deepEqual(ENGLISH_WORDS.map(word => word.id), ['cat', 'owl', 'eagle']);
assert.equal(new Set(englishSpeechLines()).size, 9);
assert.deepEqual(Object.keys(ENGLISH_VOICE_MANIFEST.clips).sort(), englishSpeechLines().sort());
for (const word of ENGLISH_WORDS) {
  assert.equal(word.letters.join(''), word.word);
  assert.equal(word.meaning, ANIMALS[word.id].name);
  for (const line of [word.speech, word.spelling, word.sentence]) {
    const clip = ENGLISH_VOICE_MANIFEST.clips[line];
    assert.match(clip, /^assets\/voice\/en-[a-zA-Z0-9_-]+\.mp3$/);
    assert.ok(existsSync(join(gameRoot, clip)), `missing English recording: ${line}`);
  }
}
assert.equal(ENGLISH_WORDS[0].sentence, "It's a cat.");
assert.equal(ENGLISH_WORDS[1].sentence, "It's an owl.");
assert.equal(ENGLISH_WORDS[2].sentence, "It's an eagle.");

state.mode = 'home'; state.completed = LESSONS.length - 1; state.englishUnlocked = false;
click('english');
assert.equal(state.mode, 'home', 'English is an epilogue, not a way to skip the guessing progress');
assert.equal(count(homeHTML(), 'english'), 0);
state.completed = LESSONS.length;
assert.equal(count(homeHTML(), 'english'), 1, 'completed players can return to the lesson from home');
assert.equal(count(finishHTML(), 'english'), 4);
const savesBeforeEnglish = saved.length;
click('english');
assert.equal(state.mode, 'english');
assert.equal(state.englishIndex, 0);
for (let index = 0; index < ENGLISH_WORDS.length; index++) {
  const word = ENGLISH_WORDS[index];
  assert.equal(state.englishIndex, index);
  let html = englishHTML();
  assert.ok(html.includes(`data-head="${word.id}" data-body="${word.id}"`));
  assert.equal(count(html, 'english-speak'), 3);
  assert.ok(html.includes('听字母拼写'));
  for (const kind of ['speech', 'spelling', 'sentence']) {
    click('english-speak', { kind });
    assert.equal(spoken.at(-1).text, word[kind]);
    assert.equal(spoken.at(-1).options.lang, 'en-US');
  }
  click('english-next');
}
assert.equal(state.mode, 'english-test');
assert.deepEqual([...state.englishOrder].sort(), ['cat', 'eagle', 'owl']);
for (let index = 0; index < ENGLISH_WORDS.length; index++) {
  const target = ENGLISH_WORDS.find(word => word.id === state.englishOrder[index]);
  assert.equal(state.englishQuizIndex, index);
  assert.equal(count(englishTestHTML(), 'english-answer'), 0, 'pictures wait for the listen request');
  click('english-answer', { animal: target.id });
  click('english-test-next');
  assert.equal(state.englishCorrect, false);
  assert.equal(state.englishQuizIndex, index);
  click('english-listen');
  assert.equal(count(englishTestHTML(), 'english-answer'), 0, 'requesting audio alone does not unlock pictures');
  playbackState({ state: 'blocked', source: 'recording', message: 'Playback blocked in test.' });
  assert.equal(count(englishTestHTML(), 'english-answer'), 0, 'blocked playback cannot unlock pictures');
  if (index === 0) elements.get('#audio-retry').listeners.click();
  else click('english-listen');
  playbackState({ state: 'playing', source: 'recording', message: '正在播放' });
  assert.equal(count(englishTestHTML(), 'english-answer'), 3);
  assert.equal(spoken.at(-1).text, target.speech);
  assert.equal(spoken.at(-1).options.lang, 'en-US');
  assert.ok(!englishTestHTML().includes(`<strong lang="en">${target.word}</strong>`), 'the spoken word is not written before the correct answer');
  const wrong = state.englishOptions.find(id => id !== target.id);
  click('english-answer', { animal: wrong });
  assert.equal(state.englishCorrect, false);
  assert.equal(count(englishTestHTML(), 'english-test-next'), 0);
  click('english-test-next');
  assert.equal(state.englishQuizIndex, index, 'a wrong answer cannot advance');
  click('english-answer', { animal: target.id });
  assert.equal(state.englishCorrect, true);
  assert.ok(englishTestHTML().includes(`<strong lang="en">${target.word}</strong>`));
  assert.equal(count(englishTestHTML(), 'english-test-next'), 1);
  click('english-answer', { animal: wrong });
  assert.equal(state.englishCorrect, true, 'a duplicate click cannot change a solved question');
  click('english-test-next');
}
assert.equal(state.mode, 'english-done');
assert.equal(count(englishDoneHTML(), 'english-repeat'), 3);
click('english-repeat', { word: 'owl' });
assert.equal(spoken.at(-1).text, 'Owl.');
assert.equal(spoken.at(-1).options.lang, 'en-US');
assert.equal(state.completed, LESSONS.length);
assert.equal(saved.length, savesBeforeEnglish, 'English practice never changes the twelve-round progress');
click('english-test');
assert.equal(state.englishQuizIndex, 0);
assert.equal(state.englishHeard, false);
assert.equal(state.englishCorrect, false);
click('english', { word: 'eagle' });
assert.equal(state.mode, 'english');
assert.equal(state.englishIndex, 2);
assert.equal(spoken.at(-1).text, 'Eagle.');
click('english-word', { index: '0' });
assert.equal(state.englishIndex, 0);
click('english-word', { index: '99' });
assert.equal(state.englishIndex, 0);
click('finish');
assert.equal(state.mode, 'finish');
state.englishUnlocked = true;
click('restart');
assert.equal(state.completed, 0);
assert.equal(state.englishUnlocked, true);
assert.equal(JSON.parse(saved.at(-1).value).englishUnlocked, true);
assert.equal(count(homeHTML(), 'english'), 1, 'restarting the game retains the unlocked review entry');
click('english');
assert.equal(state.mode, 'english');
console.log('English epilogue passed: real animal artwork, 9 recording keys, English-language playback, spelling/sentence prompts, no answer before listening, wrong-answer retry, every word once, replay, and preserved game progress.');

// The nested mixer has its own answer bank and never changes lesson progress.
const sources = starterSources();
const sourceRound11 = compose(sources[3], sources[5]);
const sourceRound12 = compose(sources[4], sources[6]);
const lessonState = () => JSON.stringify(Object.fromEntries([
  'round', 'completed', 'answered', 'feedback', 'quizStage', 'wordBuild',
  'hintRequested', 'hintStep', 'hintAttempt', 'hintFeedback', 'sourceFocus', 'englishUnlocked',
].map(key => [key, state[key]])));
const nestedState = () => JSON.stringify({
  tree: state.nestTree?.key, stage: state.nestStage, wordBuild: state.nestWordBuild,
  feedback: state.nestFeedback, focus: state.nestFocus,
  picker: state.nestPicker, undo: state.nestUndo.map(node => node.key),
  history: state.nestHistory.map(node => node.key),
});
const noNestedReveal = html => {
  assert.ok(!html.includes('class="answer-reveal'), 'the nested answer waits for correct composition and submission');
  assert.ok(!html.includes('class="revealed-name"'));
};
const noNestedSpoiler = (html = mixHTML()) => {
  noNestedReveal(html);
  assert.equal(count(html, 'nest-answer'), 0, 'nested complete-name choices are retired');
  assert.equal(count(html, 'word-pick'), 0, 'nested roots wait for a request');
  assert.equal(count(html, 'word-submit'), 0);
  // A cat/eagle join has the same spelling as the familiar owl. Longer names
  // must be absent from text, attributes, and the source picker before building.
  if (state.nestTree.name.length > 3) {
    assert.ok(!html.includes(state.nestTree.name), 'the complete nested answer is not exposed');
  }
};
function assertNestedGuess() {
  assert.equal(state.nestStage, 'guess');
  assert.equal(state.nestFeedback, '');
  assert.equal(state.nestFocus, '');
  assert.equal(state.nestPicker, null);
  assert.equal(state.nestWordBuild, null, 'a changed composition discards the old word bank');
  noNestedSpoiler();
}
function beginNested(tree) {
  state.mode = 'mix'; state.mixStyle = 'nested';
  state.nestUndo = []; state.nestHistory = [];
  setNestedTree(tree, { remember: false });
  assertNestedGuess();
}
function solveNested() {
  click('nest-build');
  assertExactBank('nested', nestedRoots(state.nestTree));
  wordClick('word-clear', 'nested');
  selectWords('nested', nestedRoots(state.nestTree));
  assert.equal(state.nestStage, 'build', 'filling the final slot never auto-submits');
  wordClick('word-submit', 'nested');
  assert.equal(state.nestStage, 'revealed');
}
function assertNestedPicture(tree = state.nestTree) {
  const result = mixHTML().match(/<svg\b[^>]*\bclass="[^"]*\bnested-result-animal\b[^"]*"[\s\S]*?<\/svg>/)?.[0];
  assert.ok(result, 'the composition has a result illustration');
  assert.ok(result.includes(`data-head="${tree.head}" data-body="${tree.body}"`));
  assert.equal((result.match(/class="animal-head"/g) || []).length, 1);
  assert.equal((result.match(/class="animal-body"/g) || []).length, 1);
}
function nestedButton(action, attributes = {}) {
  const button = [...mixHTML().matchAll(/<button\b[^>]*>/g)].map(match => match[0]).find(tag =>
    tag.includes(`data-action="${action}"`) && Object.entries(attributes).every(([key, value]) => tag.includes(`data-${key}="${value}"`)));
  assert.ok(button, `missing nested control ${action}`);
  return button;
}

state.mode = 'quiz'; state.round = 6; state.completed = 6; state.sound = true; resetRound();
click('hint');
click('hint-part', { partKind: 'head', animal: LESSONS[state.round].head });
click('build');
wordClick('word-pick', 'quiz', state.wordBuild.bank[0].id);
click('hint');
const progressBeforeNesting = lessonState();
const savesBeforeNesting = saved.length;
click('mix');
assert.equal(state.mixStyle, 'basic');
assert.equal(state.nestTree, null);
click('mix-style', { style: 'nested' });
assert.equal(state.mode, 'mix');
assert.equal(state.mixStyle, 'nested');
assert.equal(state.nestTree.depth, 2, 'the first nested game starts at the round 11/12 level');
assertNestedGuess();
assertNestedPicture();
assert.equal(lessonState(), progressBeforeNesting);
assert.equal(saved.length, savesBeforeNesting);

// Crossing the two-layer boundary rebuilds the bank for the whole question;
// undo must bring back single characters rather than reuse compact roots.
beginNested(sourceRound12);
click('nest-build');
assertExactBank('nested', ['猫', '头', '猫', '头', '鹰', '头', '猫', '头', '鹰', '头', '猫']);
wordClick('word-pick', 'nested', state.nestWordBuild.bank[0].id);
click('nest-promote', { part: 'head' });
assert.equal(state.nestTree.depth, 3);
assertNestedGuess();
click('nest-build');
assertExactBank('nested', ['猫', '头', '猫头鹰', '头', '猫头鹰', '头', '猫', '头', '猫头鹰', '头', '猫']);
assert.equal(state.nestWordBuild.bank.filter(word => word.text === '猫头鹰').length, 3, 'owl leaves stay compact on both the deep and shallow source branches');
click('nest-undo');
assert.equal(state.nestTree, sourceRound12);
assertNestedGuess();
click('nest-build');
assertExactBank('nested', ['猫', '头', '猫', '头', '鹰', '头', '猫', '头', '鹰', '头', '猫']);
assert.ok(state.nestWordBuild.bank.every(word => word.text.length === 1));

// Source selection stays available before answering without exposing the result.
beginNested(sourceRound12);
for (const stage of ['guess', 'hint']) {
  if (stage === 'hint') click('nest-hint');
  click('nest-picker', { part: 'head' });
  assert.equal(state.nestPicker, 'head');
  assert.equal(state.nestStage, stage);
  assert.ok(nestedPool().some(node => node.key === state.nestTree.key));
  noNestedSpoiler();
  click('nest-picker-close');
  assert.equal(state.nestPicker, null);
  for (const action of ['nest-answer', 'nest-choices']) click(action, { choice: '0' });
  wordClick('word-submit', 'nested');
  wordClick('word-pick', 'nested', 'w0');
  assert.equal(state.nestStage, stage, 'legacy/hidden word events cannot solve a nested game');
  assert.equal(state.nestWordBuild, null);
  noNestedSpoiler();
}

beginNested(sourceRound12);
const beforeNestedGuessSpeech = spoken.length;
click('nest-hint');
assert.equal(state.nestStage, 'hint');
noNestedSpoiler();
click('nest-build');
assert.equal(state.nestStage, 'build');
const nestedExpected = nestedRoots(sourceRound12);
assertExactBank('nested', nestedExpected);
assert.equal(nestedExpected.length, 11);
assert.equal(count(mixHTML(), 'word-pick'), 11);
noNestedReveal(mixHTML());
const bankBeforeInvalid = JSON.stringify(state.nestWordBuild);
wordClick('word-pick', 'quiz', state.nestWordBuild.bank[0].id);
wordClick('word-pick', 'nested', 'unknown-root');
wordClick('word-return', 'nested', 'unknown-root');
assert.equal(JSON.stringify(state.nestWordBuild), bankBeforeInvalid);
wordClick('word-submit', 'nested');
assert.equal(state.nestStage, 'build');
selectWords('nested', wrongOrder(nestedExpected));
const fullWrongBuilder = JSON.stringify(state.nestWordBuild);
wordClick('word-submit', 'nested');
assert.equal(state.nestStage, 'build');
assert.ok(state.nestFeedback);
assert.equal(JSON.stringify(state.nestWordBuild), fullWrongBuilder, 'a wrong nested answer remains editable');
noNestedReveal(mixHTML());
assert.ok(!spoken.slice(beforeNestedGuessSpeech).some(entry => entry.text === sourceRound12.name));
click('nest-hint');
noNestedSpoiler();
click('nest-build');
assert.equal(JSON.stringify(state.nestWordBuild), fullWrongBuilder, 'hints preserve the chosen root order');
wordClick('word-undo', 'nested');
assert.equal(state.nestWordBuild.selected.length, nestedExpected.length - 1);
const returned = state.nestWordBuild.selected[0];
wordClick('word-return', 'nested', returned);
assert.equal(state.nestWordBuild.selected.length, nestedExpected.length - 2);
wordClick('word-pick', 'nested', returned);
wordClick('word-pick', 'nested', returned);
assert.equal(state.nestWordBuild.selected.length, nestedExpected.length - 1, 'duplicate taps consume one occurrence');
solveNested();
assert.ok(mixHTML().includes(`class="revealed-name" tabindex="-1">${sourceRound12.name}</p>`));
assert.equal(count(mixHTML(), 'word-pick'), 0);
const speechAfterSolve = spoken.length;
const solvedState = nestedState();
for (const action of ['nest-answer', 'nest-choices', 'nest-build', 'nest-hint']) click(action, { choice: '0' });
for (const action of ['word-pick', 'word-submit', 'word-return', 'word-undo', 'word-clear']) wordClick(action, 'nested', returned);
assert.equal(nestedState(), solvedState, 'stale controls cannot reopen a solved nested game');
assert.equal(spoken.length, speechAfterSolve);

// Highlighting changes only the physical part, preserving the word bank in all stages.
beginNested(sourceRound11);
for (const stage of ['guess', 'hint', 'build']) {
  if (stage === 'hint') click('nest-hint');
  if (stage === 'build') click('nest-build');
  const buildBeforeFocus = JSON.stringify(state.nestWordBuild);
  for (const part of ['head', 'body']) {
    click('nest-focus', { part });
    assert.equal(state.nestStage, stage);
    assert.equal(state.nestTree, sourceRound11);
    assert.equal(state.nestFocus, part);
    assert.equal(JSON.stringify(state.nestWordBuild), buildBeforeFocus);
    assert.ok(mixHTML().includes(`source-result is-lit-${part}`));
    assert.equal(spoken.at(-1).text, part === 'head' ? QUIZ_SPEECH.sourceHead : QUIZ_SPEECH.sourceBody);
    assert.notEqual(spoken.at(-1).text, state.nestTree.name);
    if (stage !== 'build') noNestedSpoiler();
    else noNestedReveal(mixHTML());
    assertNestedPicture();
  }
}
const beforeInvalidFocus = nestedState();
click('nest-focus', { part: 'tail' });
assert.equal(nestedState(), beforeInvalidFocus);

// Every changed source/level starts a new guess, even after a reveal or a wrong answer.
solveNested();
const beforeRandom = state.nestTree;
click('nest-random');
assert.equal(state.nestTree.depth, beforeRandom.depth);
assert.notEqual(visibleSignature(state.nestTree), visibleSignature(beforeRandom));
assertNestedGuess();
click('nest-build');
selectWords('nested', wrongOrder(nestedRoots(state.nestTree)));
wordClick('word-submit', 'nested');
assert.ok(state.nestFeedback);
click('nest-focus', { part: 'head' });
click('nest-picker', { part: 'body' });
click('nest-random');
assertNestedGuess();
for (let depth = 1; depth <= MAX_NESTING; depth++) {
  solveNested();
  click('nest-focus', { part: 'head' });
  click('nest-picker', { part: 'body' });
  click('nest-level', { depth: String(depth) });
  assert.equal(state.nestTree.depth, depth);
  assert.ok(state.nestTree.name.length <= MAX_NAME_LENGTH);
  assertNestedGuess();
  assertNestedPicture();
}
for (const depth of ['0', '6', '1.5', 'NaN']) {
  const before = nestedState();
  click('nest-level', { depth });
  assert.equal(nestedState(), before, 'forged out-of-range layer controls are ignored');
}

beginNested(sourceRound11);
solveNested();
click('nest-focus', { part: 'body' });
click('nest-picker', { part: 'head' });
click('nest-swap');
assert.equal(state.nestTree.headSource, sourceRound11.bodySource);
assert.equal(state.nestTree.bodySource, sourceRound11.headSource);
assert.equal(state.nestTree.name, sourceRound11.bodySource.name + '头' + sourceRound11.headSource.name);
assert.equal(state.nestTree.head, sourceRound11.bodySource.head);
assert.equal(state.nestTree.body, sourceRound11.headSource.body);
assertNestedGuess();
assertNestedPicture();

beginNested(compose(baseAnimal('cat'), baseAnimal('eagle')));
solveNested();
click('nest-picker', { part: 'head' });
const beforeUnknownPick = nestedState();
click('nest-pick', { key: 'unknown-source' });
assert.equal(nestedState(), beforeUnknownPick);
click('nest-pick', { key: sources[3].key }); // eagle head, cat body: only its head is used.
assert.equal(state.nestTree.headSource.key, sources[3].key);
assert.equal(state.nestTree.head, 'eagle');
assert.equal(state.nestTree.body, 'eagle');
assertNestedGuess();
solveNested();
click('nest-picker', { part: 'body' });
click('nest-pick', { key: sources[4].key }); // cat head, owl body: only its body is used.
assert.equal(state.nestTree.head, 'eagle');
assert.equal(state.nestTree.body, 'owl');
assert.equal(state.nestTree.name, sources[3].name + '头' + sources[4].name);
assertNestedGuess();
assertNestedPicture();
const noPickerState = nestedState();
click('nest-pick', { key: sources[0].key });
assert.equal(nestedState(), noPickerState, 'a stale source-card event requires an open picker');

for (const part of ['head', 'body']) {
  beginNested(sourceRound12);
  solveNested();
  click('nest-promote', { part });
  assert.equal(state.nestTree.depth, sourceRound12.depth + 1);
  assert.equal(state.nestTree[`${part}Source`], sourceRound12);
  const other = part === 'head' ? 'body' : 'head';
  assert.equal(state.nestTree[`${other}Source`], sourceRound12[`${other}Source`]);
  assertNestedGuess();
  assertNestedPicture();
}

beginNested(sourceRound11);
click('nest-swap');
const swappedTree = state.nestTree;
click('nest-promote', { part: 'head' });
assert.equal(state.nestUndo.length, 2);
solveNested();
click('nest-undo');
assert.equal(state.nestTree, swappedTree);
assert.equal(state.nestUndo.length, 1);
assertNestedGuess();
click('nest-undo');
assert.equal(state.nestTree, sourceRound11);
assert.equal(state.nestUndo.length, 0);
assertNestedGuess();
const noUndoState = nestedState();
click('nest-undo');
assert.equal(nestedState(), noUndoState);

// Disabled markup is only a UI aid: handlers must enforce both limits on their own.
const fiveLayers = randomComposition(MAX_NESTING, { rng: () => 0 });
beginNested(fiveLayers);
click('nest-build');
click('nest-picker', { part: 'head' });
assert.ok(nestedButton('nest-pick', { key: fiveLayers.key }).includes(' disabled'));
const beforeDepthLimit = nestedState();
for (const part of ['head', 'body']) {
  assert.ok(nestedButton('nest-promote', { part }).includes(' disabled'));
  click('nest-promote', { part }); // click() deliberately supplies disabled:false.
  assert.equal(nestedState(), beforeDepthLimit);
  assert.ok(element('#toast').textContent.includes('5 层'));
}
click('nest-pick', { key: fiveLayers.key });
assert.equal(nestedState(), beforeDepthLimit);
assert.ok(element('#toast').textContent.includes('5 层'));

function balancedOwl(depth) {
  if (!depth) return baseAnimal('owl');
  const child = balancedOwl(depth - 1);
  return compose(child, child);
}
const longTree = compose(balancedOwl(3), baseAnimal('cat'));
assert.equal(longTree.name.length, MAX_NAME_LENGTH);
assert.equal(longTree.depth, 4);
beginNested(longTree);
assertNestedPicture();
click('nest-picker', { part: 'body' });
assert.ok(nestedButton('nest-pick', { key: baseAnimal('owl').key }).includes(' disabled'));
const beforeLengthLimit = nestedState();
for (const part of ['head', 'body']) {
  assert.ok(nestedButton('nest-promote', { part }).includes(' disabled'));
  click('nest-promote', { part });
  assert.equal(nestedState(), beforeLengthLimit);
  assert.ok(element('#toast').textContent.includes('短一点'));
}
click('nest-pick', { key: baseAnimal('owl').key });
assert.equal(nestedState(), beforeLengthLimit);
assert.ok(element('#toast').textContent.includes('短一点'));

// Dynamic nested names without a recording never invoke device speech. Fixed
// word-building cues and root words may use their own prepared audio.
let unrecordedTree = compose(baseAnimal('eagle'), baseAnimal('eagle'));
for (let depth = 2; depth <= MAX_NESTING; depth++) unrecordedTree = compose(baseAnimal('eagle'), unrecordedTree);
assert.equal(Object.hasOwn(VOICE_MANIFEST.clips, unrecordedTree.name), false);
beginNested(unrecordedTree);
const beforeUnrecordedSpeech = spoken.length;
const beforeUnrecordedPrepare = prepared.length;
for (const stage of ['guess', 'hint', 'build']) {
  if (stage === 'hint') click('nest-hint');
  if (stage === 'build') click('nest-build');
  const beforeForgedSpeech = spoken.length;
  click('nest-speak', { text: unrecordedTree.name });
  assert.equal(spoken.length, beforeForgedSpeech);
  for (const [, text] of mixHTML().matchAll(/data-action="nest-speak" data-text="([^"]*)"/g)) {
    assert.ok(Object.hasOwn(VOICE_MANIFEST.clips, text), 'only recorded names get a speaker button');
  }
}
selectWords('nested', nestedRoots(unrecordedTree));
const speechBeforeUnrecordedSubmit = spoken.length;
wordClick('word-submit', 'nested');
assert.equal(state.nestStage, 'revealed');
assert.ok(!spoken.slice(speechBeforeUnrecordedSubmit).some(entry => entry.text === unrecordedTree.name));
click('nest-speak', { text: unrecordedTree.name });
assert.ok(!spoken.slice(beforeUnrecordedSpeech).some(entry => entry.text === unrecordedTree.name));
assert.ok(!mixHTML().includes(`data-text="${unrecordedTree.name}"`));
for (const entry of spoken.slice(beforeUnrecordedSpeech)) {
  assert.ok(Object.hasOwn(VOICE_MANIFEST.clips, entry.text), 'new long answers never fall back to unrecorded device speech');
}
for (const lines of prepared.slice(beforeUnrecordedPrepare)) {
  assert.ok(lines.every(line => Object.hasOwn(VOICE_MANIFEST.clips, line)), 'nested preparation requests recorded clips only');
}

assert.equal(lessonState(), progressBeforeNesting, 'all nested play preserves the in-progress main question and English unlock');
assert.equal(saved.length, savesBeforeNesting, 'nested play never writes twelve-round progress');
const lastNestedTree = state.nestTree;
click('mix-style', { style: 'basic' });
assert.equal(count(mixHTML(), 'part'), 6);
click('mix-style', { style: 'nested' });
assert.equal(state.nestTree, lastNestedTree, 'switching mixer styles preserves the current nested work');
assert.equal(lessonState(), progressBeforeNesting);
console.log('Nested mixer passed: independent default 2-layer game, no answer in initial/hint/picker, exact root banks, explicit submit and retry/reveal, highlight-only source taps, random/swap/manual/promote resets, accurate single head/body, undo, forged-action limits at 5 layers/33 characters, and recorded-only audio.');

// Identity changes affect copy and the three personal greetings, never a quiz
// answer, a source animal's name, or the browser's saved progress identity.
const { readPersonalization } = personalizationModule;
const greetingKeys = ['welcome', 'test', 'finish'];
for (const key of greetingKeys) {
  assert.ok(!SPEECH[key].includes('米奇'), `${key} has a generic base recording`);
  assert.ok(Object.hasOwn(VOICE_MANIFEST.clips, SPEECH[key]), `${key} has a prepared generic clip`);
  const genericRequest = greetingRequest(SPEECH[key], readPersonalization(''));
  assert.equal(genericRequest.text, SPEECH[key]);
  assert.notEqual(genericRequest.options?.device, true);

  const knownRequest = greetingRequest(SPEECH[key], readPersonalization('?name=米奇'));
  assert.equal(knownRequest.text, RECORDED_GREETINGS['米奇'][key]);
  assert.ok(Object.hasOwn(VOICE_MANIFEST.clips, knownRequest.text));
  assert.notEqual(knownRequest.options?.device, true);

  const customRequest = greetingRequest(SPEECH[key], readPersonalization('?name=小米'));
  assert.equal(customRequest.text, SPEECH[key], 'unknown names keep natural recorded instructions by default');
  assert.ok(!customRequest.text.includes('米奇'));
  assert.notEqual(customRequest.options?.device, true);

  const personalRequest = greetingRequest(SPEECH[key], readPersonalization('?name=长安&say=常安&voice=personal'));
  assert.equal(personalRequest.text, `常安，${SPEECH[key]}`);
  assert.equal(personalRequest.options.device, true);
  assert.equal(personalRequest.options.fallbackText, SPEECH[key]);

  const changedReading = greetingRequest(SPEECH[key], readPersonalization('?name=米奇&say=小米&voice=personal'));
  assert.equal(changedReading.text, `小米，${SPEECH[key]}`);
  assert.equal(changedReading.options.fallbackText, SPEECH[key]);
  assert.notEqual(changedReading.text, RECORDED_GREETINGS['米奇'][key]);
}
const ordinaryLine = LESSONS[4].speech;
const ordinaryRequest = greetingRequest(ordinaryLine, readPersonalization('?name=小米&voice=personal'));
assert.equal(ordinaryRequest.text, ordinaryLine, 'question and answer recordings are never personalized');
assert.notEqual(ordinaryRequest.options?.device, true);

state.mode = 'quiz'; state.round = 4; state.completed = 4; state.englishUnlocked = false; resetRound();
click('hint');
const questionBeforeNameChange = lessonState();
const savesBeforeNameChange = saved.length;
const speechBeforeNameChange = spoken.length;
applyPersonalization(readPersonalization('?name=小米'));
assert.equal(lessonState(), questionBeforeNameChange);
noAnswers(quizHTML());
assert.equal(saved.length, savesBeforeNameChange, 'changing a name does not write progress or store identity');
assert.equal(spoken.length, speechBeforeNameChange, 'changing a name does not start narration');
assert.ok(context.document.title.includes('小米猜猜猜'));
assert.equal(element('#brand-title').textContent, '小米猜猜猜');
assert.equal(element('#brand-subtitle').textContent, '小米的专属小游戏');
assert.ok(element('#help-intro').textContent.includes('让小米自由说出'));
for (const selector of ['meta[name="application-name"]', 'meta[name="apple-mobile-web-app-title"]', 'meta[property="og:title"]']) {
  assert.equal(element(selector).getAttribute('content'), '小米猜猜猜');
}
for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
  assert.ok(element(selector).getAttribute('content').includes('小米的专属小游戏'));
}
assert.ok(homeHTML().includes('<span class="player-title">小米</span><em>猜猜猜</em>'));
assert.ok(finishHTML().includes('小米，你完成了'));
assert.ok(englishDoneHTML().includes('小米，读给家人听吧'));
assert.ok(!homeHTML().includes('米奇'));
assert.equal(pageLocation.searchParams.get('name'), '小米');

// Name speech always resolves the current URL profile after a mid-game edit.
element('#voice-test').listeners.click();
assert.equal(spoken.at(-1).text, SPEECH.test);
applyPersonalization(readPersonalization('?name=长安&say=常安&voice=personal'));
element('#voice-test').listeners.click();
assert.equal(spoken.at(-1).text, `常安，${SPEECH.test}`);
assert.equal(spoken.at(-1).options.device, true);
assert.equal(spoken.at(-1).options.fallbackText, SPEECH.test);
assert.ok(homeHTML().includes('长安'));
assert.ok(!homeHTML().includes('常安'), 'pronunciation override never replaces the displayed name');
assert.equal(pageLocation.searchParams.get('say'), '常安');
assert.equal(pageLocation.searchParams.get('voice'), 'personal');

// The adult-facing form and its voice preview read current inputs, including an
// unsaved pronunciation override. Invalid input cannot replace the active name.
const submitPlayerForm = () => element('#player-form').listeners.submit({ preventDefault() {} });
element('#player-name').value = ' 小乐 ';
element('#player-say').value = '小月';
element('#player-personal-voice').checked = true;
element('#player-voice-preview').listeners.click();
assert.equal(spoken.at(-1).text, `小月，${SPEECH.test}`);
assert.equal(spoken.at(-1).options.fallbackText, SPEECH.test);
assert.equal(pageLocation.searchParams.get('name'), '长安', 'preview does not apply an unsaved name');
submitPlayerForm();
assert.equal(pageLocation.searchParams.get('name'), '小乐');
assert.equal(pageLocation.searchParams.get('say'), '小月');
assert.equal(element('#player-name').value, '小乐');
assert.equal(element('#player-say').value, '小月');
assert.equal(element('#player-personal-voice').checked, true);
assert.equal(element('#player-pronunciation').hidden, false);
assert.equal(lessonState(), questionBeforeNameChange);
const validLink = pageLocation.href;
element('#player-name').value = '<script>';
submitPlayerForm();
assert.equal(pageLocation.href, validLink);
assert.equal(element('#player-name').getAttribute('aria-invalid'), 'true');
assert.ok(element('#player-form-error').textContent.length > 0);
element('#player-name').value = '小乐';
element('#player-say').value = '<script>';
submitPlayerForm();
assert.equal(pageLocation.href, validLink);
assert.equal(element('#player-say').getAttribute('aria-invalid'), 'true');

element('#player-generic').listeners.click();
assert.equal(lessonState(), questionBeforeNameChange, 'returning to generic preserves the unfinished question');
noAnswers(quizHTML());
assert.ok(context.document.title.includes('动物猜猜猜'));
assert.equal(element('#brand-title').textContent, '动物猜猜猜');
assert.ok(element('#help-intro').textContent.includes('让小朋友自由说出'));
assert.equal(element('#player-name').value, '');
assert.equal(element('#player-say').value, '');
assert.equal(element('#player-personal-voice').checked, false);
assert.equal(element('#player-personal-voice').disabled, true);
assert.equal(element('#player-pronunciation').hidden, true);
for (const html of [homeHTML(), finishHTML(), englishDoneHTML()]) {
  assert.ok(!html.includes('米奇'));
  assert.ok(!html.includes('小米'));
  assert.ok(!html.includes('长安'));
  assert.ok(!html.includes('常安'));
  assert.ok(!html.includes('小乐'));
  assert.ok(!html.includes('小月'));
}
for (const key of ['name', 'say', 'voice']) assert.equal(pageLocation.searchParams.has(key), false);
element('#voice-test').listeners.click();
assert.equal(spoken.at(-1).text, SPEECH.test, 'generic mode cannot retain an earlier personalized greeting');
assert.notEqual(spoken.at(-1).options?.device, true);
assert.equal(saved.length, savesBeforeNameChange);
for (const entry of saved) {
  const value = JSON.parse(entry.value);
  for (const key of ['name', 'spokenName', 'voiceMode', 'personalization']) assert.equal(Object.hasOwn(value, key), false);
}
assert.ok(historyChanges.length >= 3);
console.log('Personalization passed: unnamed defaults, current-name branding, exact recorded greeting matching, opt-in dynamic name and pronunciation fallback, generic reset without identity leakage, and no changes to quiz progress or reveal state.');
