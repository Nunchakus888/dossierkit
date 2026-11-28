import { animalSVG } from './animals.js';
import { ANIMALS, LESSONS, BONUS, makeName, explainMix } from './game-data.js';

const $ = (selector) => document.querySelector(selector);
const app = $('#app');
const STORAGE_KEY = 'little-head-swap.v1';
const ids = Object.keys(ANIMALS);
const icons = {
  sound: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 5 6m0-6-5 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-1.2.8-1.7 1.1-1.7 2.7"/><path d="M12 17h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  star: '<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1 6.2-5.6-3-5.6 3 1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  sparkle: '<path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3ZM19 2v4m-2-2h4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shuffle: '<path d="M4 6h2c4 0 7 12 11 12h3M4 18h2c1.5 0 3-1.5 4.5-4M14 8c1-1.3 2-2 3-2h3"/><path d="m17 3 3 3-3 3m0 6 3 3-3 3"/>',
  bulb: '<path d="M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0l-1 2H9l-1-2Z"/>',
  play: '<path d="m9 5 11 7-11 7V5Z"/>',
  puzzle: '<path d="M9 3H4v6a3 3 0 1 1 0 6v5h6a3 3 0 1 1 6 0h4v-6a3 3 0 1 1 0-6V3h-5a3 3 0 1 1-6 0Z"/>',
  leaf: '<path d="M20 4S8 1 5 8s4 13 10 8 5-12 5-12ZM5 21 16 9"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
};
function icon(name, fill = false) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.sparkle}</svg>`;
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function readProgress() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      completed: Number.isInteger(value.completed) && value.completed >= 0 && value.completed <= LESSONS.length ? value.completed : 0,
      sound: value.sound === true,
    };
  } catch { return { completed: 0, sound: false }; }
}
const saved = readProgress();
const state = { mode: 'home', round: 0, completed: saved.completed, sound: saved.sound, answered: false, chosen: null, feedback: '', hintShown: false, head: 'cat', body: 'owl', bonus: 0, literal: false };
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let toastTimer;
let speechTimer;
let speechSequence = 0;
let lastFocusedElement;
function saveProgress() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ completed: state.completed, sound: state.sound })); } catch { /* Play remains available in private or restricted browsers. */ }
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3400);
}
function stopSpeech() {
  speechSequence += 1;
  clearTimeout(speechTimer);
  if (canSpeak) window.speechSynthesis.cancel();
}
function announceMix() {
  const isWordplayOwl = state.head === 'cat' && state.body === 'eagle';
  say(isWordplayOwl ? explainMix(state.head, state.body) : makeName(state.head, state.body, { literal: state.literal }));
}
function say(text, { force = false, slow = false } = {}) {
  if (!force && !state.sound) return;
  if (!canSpeak) { if (force) toast('这台设备暂时不能朗读，可以请大人读一读。'); return; }
  stopSpeech();
  const sequence = speechSequence;
  const utterance = new SpeechSynthesisUtterance(String(text));
  utterance.lang = 'zh-CN';
  utterance.rate = slow ? 0.67 : 0.82;
  utterance.pitch = 1.03;
  const voices = speechSynthesis.getVoices();
  const voice = voices.find(v => /^zh[-_]CN/i.test(v.lang)) || voices.find(v => /^zh/i.test(v.lang));
  if (voice) utterance.voice = voice;
  utterance.onerror = event => {
    if (sequence !== speechSequence || ['canceled', 'interrupted'].includes(event.error)) return;
    toast('这次没有读出声音，可以再点一次小喇叭。');
  };
  // Keep a reference for WebKit until the utterance has finished.
  window.__headSwapUtterance = utterance;
  utterance.onend = () => { if (window.__headSwapUtterance === utterance) window.__headSwapUtterance = null; };
  speechSynthesis.speak(utterance);
}
function updateHeader() {
  const soundButton = $('#sound-button');
  soundButton.innerHTML = icon(state.sound ? 'sound' : 'mute');
  soundButton.setAttribute('aria-pressed', String(state.sound));
  soundButton.setAttribute('aria-label', state.sound ? '关闭自动语音' : '开启语音');
  soundButton.title = state.sound ? '关闭自动语音' : '开启语音';
  if (!canSpeak) { soundButton.setAttribute('aria-label', '查看语音说明'); soundButton.title = '查看语音说明'; }
}
function art(head, body, label = '一位小动物朋友', extraClass = '', headOnly = false) {
  return animalSVG(head, body, { className: `animal ${extraClass}`, label, decorated: false, headOnly });
}
function partsHTML(segments) { return `<div class="name-parts" aria-label="名字拆开念">${segments.map(s => `<span>${escapeHTML(s)}</span>`).join('')}</div>`; }
function modeTabs(active) {
  return `<div class="mode-tabs" role="tablist" aria-label="选择玩法"><button type="button" role="tab" aria-selected="${active === 'quiz'}" data-action="quiz">${icon('eye')}猜一猜</button><button type="button" role="tab" aria-selected="${active === 'mix'}" data-action="mix">${icon('puzzle')}拼一拼</button></div>`;
}
function progress() {
  return `<div class="progress-area"><div class="progress-track" role="progressbar" aria-label="游戏进度" aria-valuemin="0" aria-valuemax="${LESSONS.length}" aria-valuenow="${state.completed}"><i style="width:${state.completed / LESSONS.length * 100}%"></i></div><span class="progress-text">${state.round + 1} / ${LESSONS.length} 轮</span></div>`;
}
function homeHTML() {
  const resume = state.completed > 0 && state.completed < LESSONS.length;
  return `<section class="home-screen screen-enter">
    <span class="eyebrow">${icon('sparkle')}给好奇的小脑袋</span>
    <h1>咦，<em>谁的头？</em></h1>
    <p class="home-description">猫和猫头鹰，换个头会叫什么？<br>看一看，猜一猜，一起玩名字魔法。</p>
    <div class="intro-friends">
      <div class="friend-card"><span class="friend-sticker">会喵喵叫的我</span>${art('cat', 'cat', '一只猫')}<div class="friend-name">猫<button type="button" data-action="speak" data-text="猫。小猫喵喵叫。" aria-label="听一听猫的名字" title="听一听">${icon('sound')}</button></div></div>
      <div class="friend-card"><span class="friend-sticker">圆圆眼睛的我</span>${art('owl', 'owl', '一只猫头鹰')}<div class="friend-name">猫头鹰<button type="button" data-action="speak" data-text="猫头鹰。猫头鹰是一种鸟。" aria-label="听一听猫头鹰的名字" title="听一听">${icon('sound')}</button></div></div>
      <span class="between-friends" aria-hidden="true">?</span>
    </div>
    <div class="home-actions"><button class="primary-button" type="button" data-action="start">${icon('play', true)}${resume ? '继续猜一猜' : state.completed === LESSONS.length ? '再猜一遍' : '开始猜一猜'}</button><button class="secondary-button" type="button" data-action="mix">${icon('puzzle')}我想自己拼</button></div>
    <div class="play-note"><span>${icon('sound')}可以听名字</span><span>${icon('leaf')}${LESSONS.length} 轮慢慢玩</span></div>
    ${resume ? `<button class="tiny-action" type="button" data-action="restart">从第一轮开始</button>` : ''}
  </section>`;
}
function quizHTML() {
  const q = LESSONS[state.round];
  const choices = q.choices.map((choice, index) => {
    const correct = state.answered && choice === q.answer;
    const tried = !state.answered && state.chosen === index;
    return `<div class="choice-row ${correct ? 'is-correct' : tried ? 'is-try' : state.answered ? 'is-dim' : ''}"><button class="choice-button" type="button" data-action="answer" data-choice="${index}" ${state.answered ? 'disabled' : ''}><span class="choice-index" aria-hidden="true">${correct ? icon('check') : String.fromCharCode(65 + index)}</span><span>${escapeHTML(choice)}</span></button><button class="choice-speaker" type="button" data-action="speak" data-text="${escapeHTML(choice)}" aria-label="听选项${String.fromCharCode(65 + index)}：${escapeHTML(choice)}" title="听这个名字">${icon('sound')}</button></div>`;
  }).join('');
  const feedback = state.answered ? `<div class="feedback-title">${icon('star', true)}${state.chosen === null ? '原来是这样呀！' : state.round === LESSONS.length - 1 ? '哈哈，是老朋友！' : '你发现啦！'}</div><p class="explanation">${escapeHTML(q.explanation)}</p>${q.segments.length > 1 ? partsHTML(q.segments) : ''}` : escapeHTML(state.feedback);
  return `<section class="screen-enter"><div class="topline">${modeTabs('quiz')}${progress()}</div>
    <div class="game-card"><div class="game-layout">
      <div class="animal-stage"><span class="stage-label">${escapeHTML(q.phase)}</span><span class="stage-spark" aria-hidden="true">✧</span><span class="stage-spark second" aria-hidden="true">✦</span>${art(q.head, q.body, '请观察这位动物朋友的头和身体', 'animal-pop')}<span class="stage-footnote">${q.phase === '认识朋友' ? '记住它的样子，等会儿会用到哦' : '先看看头，再看看身体'}</span></div>
      <div class="question-panel"><div class="question-head"><div><p class="question-kicker">${state.round < 3 ? '认识一下' : state.round === 9 ? '最后一个小惊喜' : '名字魔法时间'}</p><h1 tabindex="-1">${escapeHTML(q.question)}</h1></div><button type="button" class="icon-button" data-action="question" aria-label="听题目" title="听题目">${icon('sound')}</button></div>
        <p class="question-instruction">${state.round < 3 || state.round === 9 ? '先说出来，再点一个答案。' : q.literal ? '按“谁＋头＋谁”，把名字接起来。' : '把头和身体的名字，接在一起。'}</p>
        <div class="choices" aria-label="选择一个名字">${choices}</div>
        ${!state.answered ? `<div class="round-helper"><button class="text-button" data-action="hint" type="button">${icon('bulb')}给我一点提示</button><button class="text-button" data-action="reveal" type="button">我说好啦，揭晓</button></div>` : ''}
        <div class="feedback" role="status" aria-live="polite">${feedback}</div>
        ${state.answered ? `<button class="primary-button next-button" data-action="next" type="button">${state.round === LESSONS.length - 1 ? '收下我的小星星' : '看看下一位朋友'}${icon('sparkle')}</button>` : ''}
      </div>
    </div></div><p class="under-card">${icon('leaf')}不用着急，换个想法再试试。</p>
  </section>`;
}
function partSelector(part, title) {
  return `<div class="part-selector ${part === 'body' ? 'body-selector' : ''}"><p class="part-title"><span class="part-dot" aria-hidden="true"></span>${title}</p><div class="part-choices" role="group" aria-label="${title}">${ids.map(id => `<button type="button" class="part-choice" data-action="part" data-part="${part}" data-animal="${id}" aria-pressed="${state[part] === id}" aria-label="${ANIMALS[id].name}的${part === 'head' ? '头' : '身体'}">${art(id, id, '', '', part === 'head')}<span>${ANIMALS[id].name}</span></button>`).join('')}</div></div>`;
}
function mixHTML() {
  const name = makeName(state.head, state.body, { literal: state.literal });
  const explanation = explainMix(state.head, state.body, { literal: state.literal });
  return `<section class="screen-enter"><div class="topline">${modeTabs('mix')}<span class="progress-text">想怎么拼，就怎么拼</span></div>
    <div class="game-card"><div class="game-layout"><div class="animal-stage mixer-stage"><span class="stage-label">我的想象动物</span><span class="stage-spark" aria-hidden="true">✧</span>${art(state.head, state.body, `${ANIMALS[state.head].name}的头，${ANIMALS[state.body].name}的身体`, 'animal-pop')}<div class="body-indicator"><span>${ANIMALS[state.head].name}的头</span><span>${ANIMALS[state.body].name}的身体</span></div></div>
      <div class="mixer-panel"><h1 tabindex="-1">换一换，变出新朋友</h1><p class="mixer-intro">点一下换头，点一下换身体。</p>${partSelector('head', '选一个头')}${partSelector('body', '选一个身体')}
        <div class="mix-result" aria-live="polite"><div><small>它的名字叫</small><p class="mix-name">${escapeHTML(name)}</p></div><button class="icon-button" type="button" data-action="mix-speak" aria-label="听名字和拼搭说明" title="听一听">${icon('sound')}</button></div>
        <p class="mix-formula">${ANIMALS[state.head].name}的头 ＋ ${ANIMALS[state.body].name}的身体</p>
        ${state.head === state.body ? `<button class="text-button" type="button" data-action="literal">${icon('sparkle')}${state.literal ? '叫它熟悉的名字' : '试试把名字念长一点'}</button>` : ''}
        <p class="mix-explain">${escapeHTML(explanation)}</p><button class="secondary-button mix-random" type="button" data-action="random">${icon('shuffle')}给我一个惊喜组合</button>
      </div></div></div><p class="under-card">${icon('bulb')}这些奇妙组合，都是我们的想象哦。</p></section>`;
}
function finishHTML() {
  return `<section class="finish-screen screen-enter"><span class="eyebrow">${icon('sparkle')}名字魔法师，完成啦</span><div class="finish-art">${art('cat', 'owl', '戴着小星星的猫头猫头鹰')}<span class="medal" aria-hidden="true">${icon('star', true)}</span></div><h1 tabindex="-1">小小脑袋，大大想象！</h1><p>你认识了三位朋友，还发现了好多新名字。<br>带着好奇心，再去拼点不一样的吧。</p><div class="finish-stars" aria-label="收获十颗好奇心小星星">${Array.from({ length: LESSONS.length }, () => icon('star', true)).join('')}</div><div class="finish-actions"><button class="primary-button" type="button" data-action="mix">${icon('puzzle')}去拼我的新朋友</button><button class="secondary-button" type="button" data-action="restart">再猜一遍</button></div><button class="bonus-button" data-action="bonus" type="button">${icon('sparkle')}和大人玩绕口令彩蛋</button></section>`;
}
function bonusHTML() {
  const q = BONUS[state.bonus];
  return `<section class="screen-enter"><div class="topline"><span class="eyebrow">${icon('sparkle')}亲子绕口令彩蛋</span><span class="progress-text">${state.bonus + 1} / ${BONUS.length}</span></div><div class="game-card"><div class="game-layout"><div class="animal-stage"><span class="stage-label">怎么还是一只猫？</span>${art('cat', 'cat', '一只普通的猫')}<span class="stage-footnote">名字越来越长，猫咪还是猫咪</span></div><div class="question-panel"><p class="question-kicker">分成三段，慢慢念</p><h1 tabindex="-1">${state.bonus ? '名字还能再长一点？' : '普通猫，也有长名字！'}</h1><p class="question-instruction">这次，把来源的名字都保留下来。</p><div class="bonus-answer">${escapeHTML(q.answer)}</div>${partsHTML(q.segments)}<p class="bonus-breakdown">拿<strong>${escapeHTML(q.sources.head.name)}</strong>的头，<br>加上<strong>${escapeHTML(q.sources.body.name)}</strong>的身体。</p><p class="question-instruction">${escapeHTML(q.explanation)}</p><div class="bonus-controls"><button class="primary-button" type="button" data-action="bonus-speak">${icon('sound')}慢慢读给我听</button>${state.bonus < BONUS.length - 1 ? `<button class="secondary-button" type="button" data-action="bonus-next">再长一点</button>` : `<button class="secondary-button" type="button" data-action="mix">自己拼一拼</button>`}</div><button class="text-button" data-action="finish" type="button">收好彩蛋</button></div></div></div></section>`;
}
function render({ focus = false, scroll = false } = {}) {
  app.innerHTML = ({ home: homeHTML, quiz: quizHTML, mix: mixHTML, finish: finishHTML, bonus: bonusHTML }[state.mode] || homeHTML)();
  updateHeader();
  if (focus) $('main h1')?.focus({ preventScroll: true });
  if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
}
function resetRound() { state.answered = false; state.chosen = null; state.feedback = ''; state.hintShown = false; }
function start(restart = false) {
  stopSpeech();
  if (restart || state.completed === LESSONS.length) { state.completed = 0; state.round = 0; saveProgress(); }
  else state.round = state.completed;
  state.mode = 'quiz';
  resetRound();
  render({ focus: true, scroll: true });
  say(LESSONS[state.round].speech);
}
function celebrate() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = $('#celebration');
  host.innerHTML = Array.from({ length: 18 }, (_, i) => `<i class="confetti" style="--x:${Math.round((Math.random() - .5) * 520)}px;--y:${Math.round(70 + Math.random() * 270)}px;--rotation:${Math.round(Math.random() * 500 - 250)}deg;--color:${['#f1c44e','#7cbd9b','#e69a85','#8fbbce'][i % 4]}"></i>`).join('');
  setTimeout(() => { host.innerHTML = ''; }, 1150);
}
function reveal(chosen = null) {
  if (state.mode !== 'quiz' || state.answered) return;
  const q = LESSONS[state.round];
  state.answered = true;
  state.chosen = chosen;
  state.completed = Math.max(state.completed, state.round + 1);
  saveProgress();
  render();
  $('[data-action="next"]')?.focus({ preventScroll: true });
  celebrate();
  say(`${chosen === null ? '原来是这样呀。' : '你发现啦！'}${q.explanation}`);
}
function openHelp() {
  stopSpeech();
  lastFocusedElement = document.activeElement;
  const dialog = $('#help-dialog');
  if (!dialog.open) dialog.showModal();
}
function closeHelp() { $('#help-dialog').close(); lastFocusedElement?.focus(); }
$('#help-button').innerHTML = icon('help');
$('#close-help').innerHTML = icon('close');
$('#help-button').addEventListener('click', openHelp);
$('#about-button').addEventListener('click', openHelp);
$('#close-help').addEventListener('click', closeHelp);
$('#close-help-primary').addEventListener('click', closeHelp);
$('#help-dialog').addEventListener('click', event => { if (event.target === $('#help-dialog')) { const box = event.target.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeHelp(); } });
$('#home-button').addEventListener('click', () => { stopSpeech(); state.mode = 'home'; render({ scroll: true }); });
$('#sound-button').addEventListener('click', () => {
  if (!canSpeak) { toast('这台设备暂时不能朗读，可以请大人读一读。'); return; }
  state.sound = !state.sound;
  saveProgress();
  updateHeader();
  if (state.sound) say('声音打开啦！点小喇叭，也可以单独听名字。', { force: true });
  else { stopSpeech(); toast('自动语音已关闭，仍可以点小喇叭听。'); }
});
app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (action === 'speak') { say(button.dataset.text, { force: true }); return; }
  if (action === 'start') { start(); return; }
  if (action === 'restart') { start(true); return; }
  if (action === 'quiz') {
    if (state.mode === 'quiz') return;
    if (state.completed === LESSONS.length) { state.mode = 'finish'; stopSpeech(); render({ focus: true, scroll: true }); }
    else start();
    return;
  }
  if (action === 'mix') { stopSpeech(); state.mode = 'mix'; render({ focus: true, scroll: true }); say('点一下换头，点一下换身体，拼出你的新朋友吧。'); return; }
  if (action === 'question') { say(LESSONS[state.round].speech, { force: true }); return; }
  if (action === 'hint') { state.feedback = LESSONS[state.round].hint; state.hintShown = true; render(); $('[data-action="hint"]')?.focus({ preventScroll: true }); say(state.feedback, { force: true }); return; }
  if (action === 'reveal') { reveal(); return; }
  if (action === 'answer') {
    if (state.answered || state.mode !== 'quiz') return;
    const index = Number(button.dataset.choice);
    if (LESSONS[state.round].choices[index] === LESSONS[state.round].answer) reveal(index);
    else {
      state.chosen = index;
      state.feedback = `再看看，慢慢想。${LESSONS[state.round].hint}`;
      render();
      $(`[data-choice="${index}"]`)?.focus({ preventScroll: true });
      say(state.feedback);
    }
    return;
  }
  if (action === 'next') {
    if (!state.answered) return;
    stopSpeech();
    if (state.round < LESSONS.length - 1) { state.round += 1; resetRound(); render({ focus: true, scroll: true }); say(LESSONS[state.round].speech); }
    else { state.mode = 'finish'; render({ focus: true, scroll: true }); celebrate(); say('小小脑袋，大大想象！十轮都完成啦。去拼出你的新朋友吧。'); }
    return;
  }
  if (action === 'part') {
    const { part, animal } = button.dataset;
    if (!['head', 'body'].includes(part) || !ids.includes(animal)) return;
    stopSpeech(); state[part] = animal; state.literal = false; render();
    $(`[data-part="${part}"][data-animal="${animal}"]`)?.focus({ preventScroll: true });
    announceMix(); return;
  }
  if (action === 'random') {
    const current = ids.indexOf(state.head) * ids.length + ids.indexOf(state.body);
    const next = (current + 1 + Math.floor(Math.random() * 8)) % 9;
    state.head = ids[Math.floor(next / 3)]; state.body = ids[next % 3]; state.literal = false;
    stopSpeech(); render(); $('[data-action="random"]')?.focus({ preventScroll: true }); announceMix(); return;
  }
  if (action === 'mix-speak') { say(explainMix(state.head, state.body, { literal: state.literal }), { force: true, slow: true }); return; }
  if (action === 'literal') { state.literal = !state.literal; render(); $('[data-action="literal"]')?.focus({ preventScroll: true }); say(makeName(state.head, state.body, { literal: state.literal })); return; }
  if (action === 'bonus') { stopSpeech(); state.bonus = 0; state.mode = 'bonus'; render({ focus: true, scroll: true }); return; }
  if (action === 'bonus-next') { stopSpeech(); state.bonus = Math.min(state.bonus + 1, BONUS.length - 1); render({ focus: true, scroll: true }); return; }
  if (action === 'bonus-speak') { say(`${BONUS[state.bonus].segments.join('，')}。${BONUS[state.bonus].explanation}`, { force: true, slow: true }); return; }
  if (action === 'finish') { stopSpeech(); state.mode = 'finish'; render({ focus: true, scroll: true }); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSpeech(); });
window.addEventListener('pagehide', stopSpeech);
render();
