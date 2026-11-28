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
const [animals, data, voice, manifest, english, englishManifest] = await Promise.all(
  ['animals.js', 'game-data.js', 'voice-lines.js', 'voice-manifest.js', 'english-data.js', 'english-voice-manifest.js'].map(file => import(pathToFileURL(join(gameRoot, file)).href)),
);
const { animalSVG } = animals;
const { ANIMALS, LESSONS, BONUS, makeName, explainMix } = data;
const { SPEECH, QUIZ_SPEECH: VOICE_QUIZ_SPEECH, bonusSpeech } = voice;
const { VOICE_MANIFEST } = manifest;
const { ENGLISH_WORDS, englishSpeechLines } = english;
const { ENGLISH_VOICE_MANIFEST } = englishManifest;
assert.equal(LESSONS.length, 12);
assert.equal(LESSONS[8].answer, '猫头鹰头猫头鹰');
assert.equal(LESSONS[9].id, 'back-to-cat');
assert.equal(LESSONS[9].answer, '猫');
assert.equal(LESSONS[10].answer, '鹰头猫头鹰头猫头鹰');
assert.equal(LESSONS[11].answer, '猫头猫头鹰头猫头鹰头猫');

const elements = new Map();
const spoken = [];
const saved = [];
let playbackState;
function element(selector) {
  if (!elements.has(selector)) elements.set(selector, {
    innerHTML: '', textContent: '', hidden: false, open: false, title: '',
    listeners: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    setAttribute() {}, focus() {}, showModal() { this.open = true; },
    close() { this.open = false; },
  });
  return elements.get(selector);
}
const context = vm.createContext({
  ANIMALS, LESSONS, BONUS, animalSVG, makeName, explainMix, SPEECH, QUIZ_SPEECH: VOICE_QUIZ_SPEECH, bonusSpeech, VOICE_MANIFEST, ENGLISH_WORDS, englishSpeechLines, ENGLISH_VOICE_MANIFEST,
  createNarrator: ({ onState }) => { playbackState = onState; return {
    stop() {}, retry() {}, prepare() { return Promise.resolve(); }, speak(text, options) { spoken.push({ text, options }); },
    info: () => ({ recordings: 1, voiceName: 'Test voice', deviceVoice: null }),
  }; },
  document: { querySelector: element, activeElement: null, addEventListener() {}, hidden: false },
  localStorage: { getItem: () => '{}', setItem(key, value) { saved.push({ key, value }); } },
  window: { matchMedia: () => ({ matches: true }), scrollTo() {}, addEventListener() {} },
  setTimeout: () => 1, clearTimeout() {}, console,
});
const source = await readFile(join(gameRoot, 'app.js'), 'utf8');
vm.runInContext(source.replace(/^import .+;\s*$/gm, '') + '\n globalThis.TEST = { state, resetRound, quizHTML, mixHTML, homeHTML, finishHTML, completeAnswer, QUIZ_SPEECH, englishHTML, englishTestHTML, englishDoneHTML };', context);
const { state, resetRound, quizHTML, mixHTML, homeHTML, finishHTML, completeAnswer, QUIZ_SPEECH, englishHTML, englishTestHTML, englishDoneHTML } = context.TEST;
const click = (action, extra = {}) => elements.get('#app').listeners.click({ target: { closest: () => ({ disabled: false, dataset: { action, ...extra } }) } });
const count = (html, action) => [...html.matchAll(new RegExp(`data-action="${action}"`, 'g'))].length;
const noReveal = html => { assert.equal(count(html, 'reveal'), 0); assert.ok(!html.includes('class="answer-reveal"')); assert.equal(count(html, 'next'), 0); };
const noAnswers = html => { noReveal(html); assert.equal(count(html, 'answer'), 0); };
let checks = 0;

for (let round = 0; round < LESSONS.length; round++) {
  state.mode = 'quiz'; state.round = round; state.completed = 0; state.sound = true; resetRound();
  const question = LESSONS[round];
  const correct = question.choices.indexOf(question.answer);
  const before = spoken.length;
  let html = quizHTML();
  noAnswers(html);
  assert.equal(count(html, 'choices'), 1);
  assert.equal(count(html, 'hint'), 1);
  assert.ok(html.includes('我猜好了，选一选'));
  assert.ok(html.includes('class="quiz-step is-current" aria-current="step"'));
  completeAnswer(correct);
  click('reveal');
  click('answer', { choice: String(correct) });
  assert.equal(state.answered, false, 'a hidden or legacy action cannot complete the question');
  assert.equal(state.completed, 0);
  click('choices');
  html = quizHTML();
  assert.equal(count(html, 'answer'), 3);
  noReveal(html);
  assert.ok(!html.includes('observation-hint'), 'direct choice does not open the hint automatically');
  assert.ok(!html.includes('part-hint-game'));
  const wrong = (correct + 1) % 3;
  click('answer', { choice: String(wrong) });
  assert.equal(state.answered, false);
  assert.equal(state.completed, 0);
  assert.equal(count(quizHTML(), 'answer'), 3);
  assert.equal(state.feedback, QUIZ_SPEECH.retryChoice);
  assert.ok(!spoken.slice(before).some(entry => entry.text === question.answer || entry.text === question.explanation));
  click('answer', { choice: String(correct) });
  html = quizHTML();
  assert.equal(state.answered, true);
  assert.equal(state.completed, round + 1);
  assert.ok(html.includes('class="answer-reveal"'));
  assert.equal(count(html, 'next'), 1);
  assert.equal(count(html, 'answer'), 0);
  assert.equal(spoken.at(-1).text, question.explanation);
  const played = spoken.length;
  click('answer', { choice: String(correct) });
  assert.equal(spoken.length, played, 'a repeated tap cannot complete twice');
  checks++;
}

// Exercise optional part finding for every source combination present in the lessons.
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
  assert.ok(html.includes('给我选项，我来选'));
  assert.ok(html.indexOf('data-action="choices"') < html.indexOf('part-hint-game'), 'optional game follows an immediately available choices button');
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
  assert.equal(state.hintStep, 'body', 'stale head card events cannot select the body');
  const wrongBody = Object.keys(ANIMALS).find(id => id !== question.body);
  click('hint-part', { partKind: 'body', animal: wrongBody });
  assert.equal(state.hintStep, 'body');
  assert.equal(state.hintFeedback, QUIZ_SPEECH.retryBody);
  click('hint-part', { partKind: 'body', animal: question.body });
  html = quizHTML();
  noAnswers(html);
  assert.equal(state.hintStep, 'done');
  assert.equal(count(html, 'hint-part'), 0);
  assert.ok(html.includes(question.sources ? QUIZ_SPEECH.sourceBothFound : QUIZ_SPEECH.bothFound));
  assert.equal(state.answered, false);
  assert.equal(state.completed, 0);
  assert.equal(saved.length, beforeSaved, 'part finding does not award progress');
  assert.ok(!spoken.slice(before).some(entry => entry.text === question.answer || entry.text === question.explanation));
  if (question.answer.length > 3) assert.ok(!html.includes(question.answer), 'a completed hint never contains the full mixed answer');
  click('choices');
  assert.equal(count(quizHTML(), 'answer'), 3);
  click('hint');
  noAnswers(quizHTML());
  assert.equal(state.hintStep, 'done', 'returning to the clue preserves solved parts');
  click('choices');
  click('answer', { choice: String(question.choices.indexOf(question.answer)) });
  click('next');
  if (round < LESSONS.length - 1) {
    assert.equal(state.round, round + 1);
    assert.equal(state.hintStep, 'head');
    assert.equal(state.hintRequested, false);
    assert.equal(state.hintFeedback, '');
    noAnswers(quizHTML());
  } else assert.equal(state.mode, 'finish');
  checks++;
}

// Hints are optional both before and during the part-identification game.
state.mode = 'quiz'; state.round = 4; state.completed = 0; resetRound();
click('hint');
click('choices');
assert.equal(state.hintStep, 'head');
assert.equal(count(quizHTML(), 'answer'), 3);
click('hint');
click('hint-part', { partKind: 'head', animal: 'cat' });
click('choices');
assert.equal(state.hintStep, 'body');
assert.equal(count(quizHTML(), 'answer'), 3);
click('hint');
noAnswers(quizHTML());
assert.equal(state.hintStep, 'body');
completeAnswer(null);
assert.equal(state.answered, false);
checks++;

assert.ok(homeHTML().includes('米奇<em>猜猜猜</em>'));
for (const head of Object.keys(ANIMALS)) for (const body of Object.keys(ANIMALS)) {
  state.mode = 'mix'; state.head = head; state.body = body;
  const html = mixHTML();
  assert.equal(count(html, 'part'), 6);
  assert.ok(html.includes(makeName(head, body)));
  assert.equal(count(html, 'mix-speak'), 1);
  checks++;
}
console.log(`Passed ${checks} interaction paths: all 12 direct choices, all 12 full hint games, optional skips/resume, and all 9 mixer combinations.`);
console.log('Confirmed: no reveal action; no final answer buttons before a request; no answer/explanation speech before a correct choice; no progress awarded by clues; next round resets clues; branding intact.');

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
  assert.equal(new Set(q.choices).size, 3);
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
  for (const stage of ['guess', 'hint', 'choices']) {
    if (stage === 'hint') click('hint');
    if (stage === 'choices') click('choices');
    for (const part of ['head', 'body']) {
      click('source-part', { sourcePart: part });
      assert.equal(state.quizStage, stage);
      assert.equal(state.answered, false);
      assert.equal(state.completed, 10);
      assert.ok(quizHTML().includes(`source-result is-lit-${part}`));
      if (stage !== 'choices') noAnswers(quizHTML());
    }
  }
  click('answer', { choice: String(q.choices.indexOf(q.answer)) });
  assert.ok(!quizHTML().includes('哈哈，是老朋友！'));
}
state.mode = 'quiz'; state.round = 9; resetRound();
click('choices'); click('answer', { choice: '1' });
assert.ok(quizHTML().includes('哈哈，是老朋友！'));
assert.ok(!quizHTML().includes('收下我的小星星'));
click('next');
assert.equal(state.round, 10);
assert.equal(state.mode, 'quiz');
assert.equal(state.sourceFocus, '');
console.log('Source rounds passed: IDs, source rounds, physical parts, 3 unique choices, one head/body, source highlights in all stages, no early combined name, and old-friend reveal only on round 10.');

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
