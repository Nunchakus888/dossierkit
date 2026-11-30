import { animalSVG } from './animals.js?v=7';
import { ANIMALS, LESSONS, BONUS, makeName, explainMix } from './game-data.js?v=4';
import { SPEECH, QUIZ_SPEECH, RECORDED_GREETINGS, bonusSpeech } from './voice-lines.js?v=9';
import { VOICE_MANIFEST } from './voice-manifest.js?v=9';
import { createNarrator } from './audio-player.js?v=8';
import { ENGLISH_WORDS, englishSpeechLines } from './english-data.js?v=5';
import { ENGLISH_VOICE_MANIFEST } from './english-voice-manifest.js?v=5';
import { MAX_NESTING, MAX_NAME_LENGTH, compose, compositionIssue, randomComposition, starterSources } from './nested-mix.js?v=6';
import { MAX_PLAYER_NAME_LENGTH, normalizePlayerName, readPersonalization, buildPersonalizationURL, personalizationCopy } from './personalization.js?v=8';
import { lessonRoots, nestedRoots, createWordBuilder, placeWord, removeWord, moveWord, clearWords, canSubmit, isWordAnswer } from './word-builder.js?v=10';

const $ = (selector) => document.querySelector(selector);
const app = $('#app');
const STORAGE_KEY = 'little-head-swap.v1';
const ids = Object.keys(ANIMALS);
let personalization = readPersonalization(window.location?.search || '');
let playerCopy = personalizationCopy(personalization);
const icons = {
  sound: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m16 9 5 6m0-6-5 6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.2 1.8c-1.2.8-1.7 1.1-1.7 2.7"/><path d="M12 17h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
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
      englishUnlocked: value.englishUnlocked === true || value.completed === LESSONS.length,
    };
  } catch { return { completed: 0, sound: false, englishUnlocked: false }; }
}
const saved = readProgress();
const state = { mode: 'home', round: 0, completed: saved.completed, sound: saved.sound, answered: false, wordBuild: null, feedback: '', quizStage: 'guess', hintRequested: false, hintStep: 'head', hintAttempt: null, hintFeedback: '', sourceFocus: '', head: 'cat', body: 'owl', bonus: 0, literal: false };
Object.assign(state, { englishUnlocked: saved.englishUnlocked, englishIndex: 0, englishQuizIndex: 0, englishOrder: [], englishOptions: [], englishHeard: false, englishCorrect: false, englishSelected: null, englishFeedback: '' });
Object.assign(state, { mixStyle: 'basic', nestTree: null, nestStage: 'guess', nestWordBuild: null, nestFeedback: '', nestFocus: '', nestPicker: null, nestHistory: [], nestUndo: [] });
let toastTimer;
let lastFocusedElement;
let englishListenRequest = null;
const narrator = createNarrator({ element: $('#narration-audio'), manifest: { ...VOICE_MANIFEST, clips: { ...VOICE_MANIFEST.clips, ...ENGLISH_VOICE_MANIFEST.clips } }, onState: updateAudioState });
function saveProgress() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ completed: state.completed, sound: state.sound, englishUnlocked: state.englishUnlocked })); } catch { /* Play remains available in private or restricted browsers. */ }
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3400);
}
function stopSpeech() {
  englishListenRequest = null;
  narrator.stop();
}
function announceMix() {
  const isWordplayOwl = state.head === 'cat' && state.body === 'eagle';
  say(isWordplayOwl ? explainMix(state.head, state.body) : makeName(state.head, state.body, { literal: state.literal }));
}
function greetingRequest(text, profile = personalization) {
  const cue = ['welcome', 'test', 'finish'].find(key => SPEECH[key] === text);
  if (!cue || !profile.name) return { text, options: {} };
  const recorded = profile.spokenName === profile.name && RECORDED_GREETINGS[profile.name]?.[cue];
  if (recorded && Object.prototype.hasOwnProperty.call(VOICE_MANIFEST.clips, recorded)) {
    return { text: recorded, options: {} };
  }
  if (profile.voiceMode === 'personal') {
    return { text: `${profile.spokenName}，${text}`, options: { device: true, fallbackText: text } };
  }
  return { text, options: {} };
}
function prepareSpeech(lines) {
  // Custom names never cause a synthesis request during preload. The generic
  // recording is ready if an explicitly selected device voice cannot start.
  const recordings = lines.map(text => {
    const request = greetingRequest(text);
    return request.options.fallbackText || request.text;
  });
  void narrator.prepare(recordings);
}
function say(text, { force = false, slow = false } = {}) {
  englishListenRequest = null;
  if (!force && !state.sound) { stopSpeech(); return; }
  const request = greetingRequest(text);
  narrator.speak(request.text, { slow, ...request.options });
}
function sayEnglish(text, { listeningQuestion = false } = {}) {
  if (!listeningQuestion) englishListenRequest = null;
  narrator.speak(text, { lang: 'en-US' });
}
function updateAudioState(playback) {
  const failed = ['blocked', 'error', 'unavailable'].includes(playback.state);
  $('#audio-notice').hidden = !failed;
  $('#audio-notice-text').textContent = failed ? playback.message : '';
  $('#sound-button').classList.toggle('is-speaking', playback.state === 'playing');
  $('#sound-button').classList.toggle('is-loading', playback.state === 'loading');
  $('#audio-playback-status').textContent = playback.message || '点“试听一句”，听听现在的声音。';
  if (englishListenRequest && state.mode === 'english-test'
    && englishListenRequest.index === state.englishQuizIndex && englishListenRequest.id === englishQuizWord()?.id) {
    if (playback.state === 'playing') {
      englishListenRequest = null; state.englishHeard = true; render();
      $('[data-action="english-listen"]')?.focus({ preventScroll: true });
    }
  }
  updateVoiceInfo();
}
function englishIsUnlocked() { return state.englishUnlocked || state.completed === LESSONS.length; }
function updateVoiceInfo() {
  const info = narrator.info();
  $('#voice-source').textContent = info.recordings
    ? `当前声音：${info.provider === 'doubao' ? '豆包 · ' : ''}${info.voiceName || '中文配音'}。点小喇叭播放已准备好的音频。`
    : info.deviceVoice ? `当前声音：设备中文朗读（${info.deviceVoice}）。` : '当前设备未提供可用的中文朗读。';
  $('#device-voice-test').hidden = !info.deviceVoice || !info.recordings;
  $('#english-voice-source').textContent = `英语小彩蛋：${ENGLISH_VOICE_MANIFEST.voiceName || '英文配音'}。`;
}
function updateHeader() {
  const soundButton = $('#sound-button');
  soundButton.innerHTML = icon(state.sound ? 'sound' : 'mute');
  soundButton.setAttribute('aria-pressed', String(state.sound));
  soundButton.setAttribute('aria-label', state.sound ? '关闭自动语音' : '开启语音');
  soundButton.title = state.sound ? '关闭自动语音' : '开启语音';
}
function updateIdentity() {
  document.title = `${playerCopy.title} · ${personalization.name ? playerCopy.subtitle : '看图猜名字'}`;
  $('#brand-title').textContent = playerCopy.title;
  $('#brand-subtitle').textContent = playerCopy.subtitle;
  $('#help-intro').textContent = `每一轮先看图、听题，让${personalization.name || '小朋友'}自由说出想到的名字。准备好了，点“我来拼名字”，用刚刚好的一组词块拼出答案；每块用一次，拼好后点“检查答案”，答对再听讲解。`;
  const description = `${personalization.name ? playerCopy.subtitle : '给每一个好奇的小朋友的动物小游戏'}。和猫、猫头鹰、鹰一起，听一听、猜一猜、自由拼，玩有趣的名字魔法。`;
  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) $(selector)?.setAttribute('content', description);
  for (const selector of ['meta[name="application-name"]', 'meta[name="apple-mobile-web-app-title"]', 'meta[property="og:title"]']) $(selector)?.setAttribute('content', playerCopy.title);
}
function updatePlayerForm() {
  const hasName = Boolean(normalizePlayerName($('#player-name').value));
  $('#player-personal-voice').disabled = !hasName;
  $('#player-pronunciation').hidden = !hasName || !$('#player-personal-voice').checked;
  $('#player-form-error').textContent = '';
  $('#player-name').removeAttribute('aria-invalid');
  $('#player-say').removeAttribute('aria-invalid');
}
function syncPlayerForm() {
  $('#player-name').value = personalization.name;
  $('#player-say').value = personalization.spokenName !== personalization.name ? personalization.spokenName : '';
  $('#player-personal-voice').checked = personalization.voiceMode === 'personal';
  $('#player-link').value = buildPersonalizationURL(window.location.href, personalization);
  updatePlayerForm();
}
function currentProfileForm() {
  const nameInput = $('#player-name');
  const sayInput = $('#player-say');
  const name = normalizePlayerName(nameInput.value);
  const useDevice = Boolean(name && $('#player-personal-voice').checked);
  const spokenName = useDevice ? normalizePlayerName(sayInput.value) || name : name;
  let invalid;
  if (nameInput.value.trim() && !name) invalid = nameInput;
  else if (useDevice && sayInput.value.trim() && !normalizePlayerName(sayInput.value)) invalid = sayInput;
  if (invalid) {
    $('#player-form-error').textContent = `请填写 ${MAX_PLAYER_NAME_LENGTH} 个字以内的名字，可以用中英文、数字、空格或间隔符。`;
    invalid.setAttribute('aria-invalid', 'true'); invalid.focus(); return null;
  }
  return { name, spokenName, voiceMode: useDevice ? 'personal' : 'natural' };
}
function applyPersonalization(profile, { updateURL = true } = {}) {
  const url = buildPersonalizationURL(window.location.href, profile);
  // Re-parse to keep all entry points behind the same validation rules.
  personalization = readPersonalization(new URL(url).search);
  playerCopy = personalizationCopy(personalization);
  if (updateURL) window.history.replaceState(null, '', url);
  stopSpeech(); updateIdentity(); syncPlayerForm(); render();
}
async function copyPlayerLink() {
  const profile = currentProfileForm();
  if (!profile) return;
  applyPersonalization(profile);
  const input = $('#player-link');
  try {
    await navigator.clipboard.writeText(input.value);
    $('#player-form-status').textContent = personalization.name ? '专属链接复制好啦，可以发给家人一起玩。' : '通用链接复制好啦。';
    $('#copy-player-link').innerHTML = icon('check');
    setTimeout(() => { $('#copy-player-link').innerHTML = icon('copy'); }, 1800);
  } catch {
    input.focus(); input.select();
    $('#player-form-status').textContent = '链接已选中，长按或按住复制键就能复制。';
  }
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
    <span class="eyebrow">${icon('sparkle')}${escapeHTML(playerCopy.eyebrow)}</span>
    <h1${[...personalization.name].length > 6 ? ' class="has-long-name"' : ''}><span class="player-title">${escapeHTML(personalization.name || '动物')}</span><em>猜猜猜</em></h1>
    <p class="home-description">${escapeHTML(playerCopy.greeting)}<br>先认识猫、猫头鹰和鹰，再玩名字魔法。</p>
    <div class="intro-friends intro-friends-three" aria-label="认识三位动物朋友">
      <article class="friend-card"><div class="friend-portrait">${art('cat', 'cat', '一只猫')}</div><div class="friend-copy"><div class="friend-name"><button class="friend-name-button" type="button" data-action="speak" data-text="${SPEECH.cat}" aria-label="听一听猫的名字" title="听一听猫的名字"><span>猫</span>${icon('sound')}</button></div><div class="friend-features"><span>有胡须</span><span>长尾巴</span></div><p class="friend-fact">身上有毛，四只脚。</p></div></article>
      <article class="friend-card"><div class="friend-portrait">${art('owl', 'owl', '一只猫头鹰')}</div><div class="friend-copy"><div class="friend-name"><button class="friend-name-button" type="button" data-action="speak" data-text="${SPEECH.owl}" aria-label="听一听猫头鹰的名字" title="听一听猫头鹰的名字"><span>猫头鹰</span>${icon('sound')}</button></div><div class="friend-features"><span>圆脸盘</span><span>大圆眼</span></div><p class="friend-fact">我是一种鸟。</p></div></article>
      <article class="friend-card"><div class="friend-portrait">${art('eagle', 'eagle', '一只鹰')}</div><div class="friend-copy"><div class="friend-name"><button class="friend-name-button" type="button" data-action="speak" data-text="鹰" aria-label="听一听鹰的名字" title="听一听鹰的名字"><span>鹰</span>${icon('sound')}</button></div><div class="friend-features"><span>弯钩嘴</span><span>长翅羽</span></div><p class="friend-fact">我也是一种鸟。</p></div></article>
    </div>
    <div class="home-actions"><button class="primary-button" type="button" data-action="start">${icon('play', true)}${resume ? '继续猜一猜' : state.completed === LESSONS.length ? '再猜一遍' : '开始猜一猜'}</button><button class="secondary-button" type="button" data-action="mix">${icon('puzzle')}我想自己拼</button></div>
    <div class="play-note"><span>${icon('sound')}可以听名字</span><span>${icon('leaf')}${LESSONS.length} 轮慢慢玩</span></div>
    ${resume ? `<button class="tiny-action" type="button" data-action="restart">从第一轮开始</button>` : ''}
    ${englishIsUnlocked() ? `<button class="english-home-link" type="button" data-action="english">${icon('sound')}再学 3 个英文单词</button>` : ''}
  </section>`;
}
function quizStepsHTML() {
  const current = ['guess', 'hint', 'build'].indexOf(state.quizStage);
  return `<ol class="quiz-steps" aria-label="先猜一猜，需要时找线索，再拼名字">${[
    ['eye', '猜一猜'], ['bulb', '找线索'], ['puzzle', '拼名字'],
  ].map(([symbol, label], index) => {
    const done = state.answered || (index < current && (index !== 1 || state.hintRequested));
    return `<li class="quiz-step ${!state.answered && index === current ? 'is-current' : done ? 'is-done' : ''}"${!state.answered && index === current ? ' aria-current="step"' : ''}><span class="quiz-step-icon">${icon(done ? 'check' : symbol)}</span><span>${label}</span></li>`;
  }).join('')}</ol>`;
}
function hintPartArt(id, part) {
  // Crop the existing drawing to the part being compared, without revealing the
  // other part's identity or introducing a second set of illustration assets.
  const svg = art(id, id, `${ANIMALS[id].name}的${part === 'head' ? '头' : '身体'}`, '', part === 'head');
  return svg.replace('viewBox="0 0 360 400"', `viewBox="${part === 'head' ? '72 108 216 190' : '35 198 290 190'}"`);
}
function hintGameHTML() {
  const done = state.hintStep === 'done';
  const part = state.hintStep;
  const completionCue = LESSONS[state.round].sources ? QUIZ_SPEECH.sourceBothBuilt : QUIZ_SPEECH.bothBuilt;
  const cue = done ? completionCue : part === 'head' ? QUIZ_SPEECH.lookHead : QUIZ_SPEECH.lookBody;
  const title = done ? '头和身体，都找到啦！' : part === 'head' ? '找找头：和谁最像？' : '找找身体：和谁最像？';
  return `<section class="part-hint-game ${done ? 'is-complete' : ''}" aria-label="可选的找头和身体小游戏" data-hint-step="${part}">
    <div class="part-hint-heading"><h2 tabindex="-1">${title}</h2><button class="icon-button" type="button" data-action="speak" data-text="${escapeHTML(cue)}" aria-label="听找找看怎么玩" title="听一听">${icon('sound')}</button></div>
    <div class="part-hint-progress" aria-label="找找看进度"><span class="${part !== 'head' ? 'is-found' : ''}">${icon(part !== 'head' ? 'check' : 'eye')}找找头</span><span class="${done ? 'is-found' : ''}">${icon(done ? 'check' : 'eye')}找找身体</span></div>
    ${done ? `<p class="part-hint-complete" role="status" aria-live="polite">${escapeHTML(completionCue)}</p>` : `<div class="part-hint-cards" role="group" aria-label="选择最像的${part === 'head' ? '头' : '身体'}">${ids.map(id => `<button class="part-hint-card ${state.hintAttempt === id ? 'is-try' : ''}" type="button" data-action="hint-part" data-part-kind="${part}" data-animal="${id}" aria-label="选择${ANIMALS[id].name}的${part === 'head' ? '头' : '身体'}"><span class="part-hint-art ${part === 'body' ? 'is-body' : ''}">${hintPartArt(id, part)}</span><span>${ANIMALS[id].name}</span></button>`).join('')}</div>`}
    ${state.hintFeedback && !done ? `<p class="part-hint-feedback" role="status" aria-live="polite">${escapeHTML(state.hintFeedback)}</p>` : ''}
    ${!done ? '<p class="part-hint-optional">也可以直接去拼名字，随时回来找线索。</p>' : ''}
  </section>`;
}
function sourceStageHTML(q, focusedPart) {
  return `<div class="animal-stage source-stage"><p class="source-stage-title">从这两张图里取一部分</p><p class="source-rule">这两轮按来源的<strong>完整名字</strong>接龙。<br>名字变长，图上仍只有一个头和一个身体。</p><div class="source-cards" aria-label="头和身体的来源">${['head', 'body'].map(part => {
    const source = q.sources[part];
    const label = part === 'head' ? '头' : '身体';
    return `<div class="source-card source-for-${part}" data-source-id="${source.id}" data-source-round="${source.round}"><button class="source-card-select" type="button" data-action="source-part" data-source-part="${part}" aria-pressed="${focusedPart === part}" aria-label="点亮第${source.round}张取来的${label}"><span class="source-card-tag">第${source.round}张 · 取${label}</span>${art(source.head, source.body, `第${source.round}张：${source.name}，只取${label}`, 'source-animal')}<span class="source-card-name">${escapeHTML(source.name)}</span><span class="source-card-action">${icon('eye')}点亮${label}</span></button><button class="source-name-speaker" type="button" data-action="speak" data-text="${escapeHTML(source.name)}" aria-label="听第${source.round}张的名字：${escapeHTML(source.name)}">${icon('sound')}听来源名字</button></div>`;
  }).join('')}</div><p class="source-image-note">淡色部分留在原图，只取亮着的部分。</p><div class="source-result ${focusedPart ? `is-lit-${focusedPart}` : ''}" aria-label="取出的头和身体组成的结果"><p class="source-result-title">拼到一起 ↓</p>${art(q.head, q.body, '从两张来源图取来的一个头和一个身体', 'source-result-animal')}<div class="source-result-legend"><span>头来自第${q.sources.head.round}张</span><span>身体来自第${q.sources.body.round}张</span></div></div></div>`;
}
function wordBuilderHTML(builder, scope) {
  if (!builder) return '';
  const pronunciation = { '猫': 'māo', '猫头鹰': 'māo tóu yīng', '鹰': 'yīng', '头': 'tóu' };
  const words = new Map(builder.bank.map(word => [word.id, word]));
  const complete = canSubmit(builder);
  const retry = scope === 'quiz' ? state.feedback : state.nestFeedback;
  const startingTip = builder.bank.some(word => word.text === '猫头鹰')
    ? '长名字里的“猫头鹰”合成一块，慢慢拼。'
    : builder.bank.length === 1 ? '先用这一块，认识一位朋友。' : '这次一字一块，按顺序拼出名字。';
  return `<section class="word-builder" data-word-scope="${scope}" aria-label="用词块拼出名字">
    <div class="word-build-heading"><h2>我拼的名字</h2><p class="word-build-count" role="status" aria-live="polite">已拼 <strong>${builder.selected.length}</strong> / ${builder.bank.length} 块</p></div>
    <div class="word-answer ${retry ? 'is-retry' : ''} ${complete ? 'is-full' : ''}" role="group" aria-label="已拼的词块，点一下可以退回">
      ${builder.selected.length ? builder.selected.map((id, index) => `<button class="word-tile word-placed" type="button" data-action="word-return" data-scope="${scope}" data-word-id="${id}" aria-label="${escapeHTML(words.get(id).text)}，答案第${index + 1}块，点一下退回词库" title="点一下退回；左右方向键可调整位置"><span>${escapeHTML(words.get(id).text)}</span></button>`).join('') : `<p class="word-answer-empty">${icon('puzzle')}把下面的词块，按顺序放到这里</p>`}
    </div>
    <div class="word-edit-tools"><p>点答案里的词块，可以退回重排。</p><div><button class="text-button" type="button" data-action="word-undo" data-scope="${scope}"${builder.selected.length ? '' : ' disabled'}>撤回一块</button><button class="text-button" type="button" data-action="word-clear" data-scope="${scope}"${builder.selected.length ? '' : ' disabled'}>重新拼</button></div></div>
    <div class="word-bank-heading"><h3>词块盒</h3><span>每块都用一次，刚刚好</span></div>
    <div class="word-bank" role="group" aria-label="可用词块，共${builder.bank.length}块">
      ${builder.bank.map((word, index) => { const used = builder.selected.includes(word.id); return `<button class="word-tile word-available ${used ? 'is-used' : ''}" type="button" data-action="word-pick" data-scope="${scope}" data-word-id="${word.id}" aria-label="${escapeHTML(word.text)}，词块第${index + 1}块，${used ? '已使用' : '放入答案'}"${used ? ' disabled' : ''}><span>${escapeHTML(word.text)}</span><small aria-hidden="true">${pronunciation[word.text]}</small></button>`; }).join('')}
    </div>
    <button class="primary-button word-submit" type="button" data-action="word-submit" data-scope="${scope}"${complete ? '' : ' disabled'}>${icon('check')}检查答案</button>
    ${!complete ? `<p class="word-build-tip">${builder.selected.length ? `还剩 ${builder.bank.length - builder.selected.length} 块，接着拼吧。` : startingTip}</p>` : '<p class="word-build-tip">都放好啦！读一遍，再检查。</p>'}
  </section>`;
}
function handleWordAction(action, button) {
  const scope = button.dataset.scope;
  const quiz = scope === 'quiz' && state.mode === 'quiz' && !state.answered && state.quizStage === 'build';
  const nested = scope === 'nested' && state.mode === 'mix' && state.mixStyle === 'nested' && state.nestStage === 'build';
  if (!quiz && !nested) return;
  const key = quiz ? 'wordBuild' : 'nestWordBuild';
  const feedbackKey = quiz ? 'feedback' : 'nestFeedback';
  const builder = state[key];
  if (!builder) return;
  const id = button.dataset.wordId;
  const word = builder.bank.find(item => item.id === id);
  if (action === 'word-submit') {
    if (!canSubmit(builder)) return;
    stopSpeech();
    const target = quiz ? LESSONS[state.round].answer : state.nestTree.name;
    if (isWordAnswer(builder, target)) {
      if (quiz) completeAnswer();
      else {
        state.nestStage = 'revealed'; state.nestFeedback = ''; render();
        $('.revealed-name')?.focus({ preventScroll: true }); celebrate();
        if (hasRecordedName(target)) say(target);
      }
    } else {
      state[feedbackKey] = '词块都用上啦，再调整一下顺序。先想想谁提供头，再想想谁提供身体。';
      render();
      $(`[data-action="word-submit"][data-scope="${scope}"]`)?.focus({ preventScroll: true });
      say(QUIZ_SPEECH.retryBuild);
    }
    return;
  }
  let next = builder;
  if (action === 'word-pick') next = placeWord(builder, id);
  else if (action === 'word-return') next = removeWord(builder, id);
  else if (action === 'word-undo') next = removeWord(builder, builder.selected[builder.selected.length - 1]);
  else if (action === 'word-clear') next = clearWords(builder);
  else if (action === 'word-move') {
    const delta = Number(button.dataset.delta);
    if (delta === -1 || delta === 1) next = moveWord(builder, id, delta);
  }
  if (next === builder) return;
  stopSpeech(); state[key] = next; state[feedbackKey] = ''; render();
  const focus = action === 'word-move' ? `[data-action="word-return"][data-word-id="${id}"]`
    : action === 'word-return' ? `[data-action="word-pick"][data-word-id="${id}"]`
      : canSubmit(next) ? '[data-action="word-submit"]' : '[data-action="word-pick"]:not(:disabled)';
  $(`.word-builder[data-word-scope="${scope}"] ${focus}`)?.focus({ preventScroll: true });
  // Read only prepared root recordings. The connector 头 is shown with pinyin;
  // a tile tap never falls through to an unavailable device speech engine.
  if (action === 'word-pick' && word && hasRecordedName(word.text)) say(word.text);
}
function quizHTML() {
  const q = LESSONS[state.round];
  // Roots are created and displayed only after the child requests the builder.
  // Observation cards identify individual parts, never the complete answer.
  const builder = !state.answered && state.quizStage === 'build' ? wordBuilderHTML(state.wordBuild, 'quiz') : '';
  const hint = !state.answered && state.quizStage === 'hint' ? `<aside class="observation-hint" aria-label="观察小线索"><div class="hint-heading"><span>${icon('bulb')}观察小线索</span><button class="icon-button" type="button" data-action="speak" data-text="${escapeHTML(q.hint)}" aria-label="再听一遍提示" title="听提示">${icon('sound')}</button></div><p tabindex="-1">${escapeHTML(q.hint)}</p></aside>` : '';
  const hintGame = !state.answered && state.quizStage === 'hint' ? hintGameHTML() : '';
  const revealTitle = q.id === 'back-to-cat' ? '哈哈，是老朋友！' : '拼对啦，你发现了！';
  const answer = state.answered ? `<div class="answer-reveal" role="status" aria-live="polite"><div class="feedback-title">${icon('star', true)}${revealTitle}</div><div class="answer-heading"><p class="revealed-name" tabindex="-1">${escapeHTML(q.answer)}</p><button class="icon-button" type="button" data-action="speak" data-text="${escapeHTML(q.answer)}" aria-label="听答案：${escapeHTML(q.answer)}" title="听答案">${icon('sound')}</button></div>${q.segments.length > 1 ? partsHTML(q.segments) : ''}<p class="explanation">${escapeHTML(q.explanation)}</p></div><button class="primary-button next-button" data-action="next" type="button">${state.round === LESSONS.length - 1 ? '收下我的小星星' : '看看下一位朋友'}${icon('sparkle')}</button>` : '';
  const actions = state.answered ? '' : state.quizStage === 'guess'
    ? `<div class="guess-actions"><button class="primary-button build-button" data-action="build" type="button">${icon('puzzle')}我来拼名字</button><button class="secondary-button hint-button" data-action="hint" type="button">${icon('bulb')}给我一点提示</button></div>`
    : state.quizStage === 'hint'
      ? `<div class="guess-actions"><button class="primary-button build-button" data-action="build" type="button">${icon('puzzle')}${state.wordBuild?.selected.length ? '接着拼名字' : '给我词块，我来拼'}</button></div>`
      : `<div class="word-hint-link"><button class="text-button" data-action="hint" type="button">${icon('bulb')}${state.hintRequested ? '再看看提示' : '给我一点提示'}</button></div>`;
  const focusedPart = state.sourceFocus || (!state.answered && state.quizStage === 'hint' && state.hintStep !== 'done' ? state.hintStep : '');
  const stageNote = focusedPart === 'head' ? '找找这个头，和哪位朋友最像？' : focusedPart === 'body' ? '再看看身体，和哪位朋友最像？' : '看一看，猜一猜，慢慢来。';
  return `<section class="screen-enter"><div class="topline">${modeTabs('quiz')}${progress()}</div>
    <div class="game-card"><div class="game-layout">
      ${q.sources ? sourceStageHTML(q, focusedPart) : `<div class="animal-stage ${focusedPart ? `quiz-animal-focus-${focusedPart}` : ''}"><span class="stage-label">${escapeHTML(q.phase)}</span><span class="stage-spark" aria-hidden="true">✧</span><span class="stage-spark second" aria-hidden="true">✦</span>${art(q.head, q.body, '请观察这位动物朋友的头和身体', 'animal-pop')}<span class="stage-footnote">${stageNote}</span></div>`}
      <div class="question-panel progressive-question" data-quiz-stage="${state.answered ? 'revealed' : state.quizStage}">${quizStepsHTML()}<div class="question-head"><div><p class="question-kicker">${state.answered ? '拼对啦，一起听讲解' : state.quizStage === 'guess' ? '先自己猜一猜' : state.quizStage === 'hint' ? '找找线索，再想一想' : '把词块拼成名字'}</p><h1 tabindex="-1">${escapeHTML(q.question)}</h1></div><button type="button" class="icon-button" data-action="question" aria-label="听题目" title="听题目">${icon('sound')}</button></div>
        ${!state.answered ? `<p class="question-instruction">${q.sources ? '先听两张来源卡的名字，这轮把完整名字接起来。' : state.quizStage === 'build' ? '词块数量刚刚好，按你想到的顺序拼起来。' : state.quizStage === 'hint' ? '想好就去拼名字，也可以先找找头和身体。' : '先说出你想到的名字，想好了再拿词块。'}</p>` : ''}
        ${hint}${builder}
        ${!state.answered && state.feedback ? `<div class="feedback word-feedback" role="status" aria-live="polite">${escapeHTML(state.feedback)}</div>` : ''}
        ${actions}${hintGame}${answer}
      </div>
    </div></div><p class="under-card">${icon('leaf')}慢慢想，一块一块拼。</p>
  </section>`;
}
function partSelector(part, title) {
  return `<div class="part-selector ${part === 'body' ? 'body-selector' : ''}"><p class="part-title"><span class="part-dot" aria-hidden="true"></span>${title}</p><div class="part-choices" role="group" aria-label="${title}">${ids.map(id => `<button type="button" class="part-choice" data-action="part" data-part="${part}" data-animal="${id}" aria-pressed="${state[part] === id}" aria-label="${ANIMALS[id].name}的${part === 'head' ? '头' : '身体'}"><span class="part-choice-art${part === 'body' ? ' is-body' : ''}">${hintPartArt(id, part)}</span><span>${ANIMALS[id].name}</span></button>`).join('')}</div></div>`;
}
function mixHTML() {
  if (state.mixStyle === 'nested') return nestedMixHTML();
  const name = makeName(state.head, state.body, { literal: state.literal });
  const explanation = explainMix(state.head, state.body, { literal: state.literal });
  return `<section class="screen-enter"><div class="topline">${modeTabs('mix')}<span class="progress-text">想怎么拼，就怎么拼</span></div>
    ${mixStyleHTML()}<div class="game-card"><div class="game-layout"><div class="animal-stage mixer-stage"><span class="stage-label">我的想象动物</span><span class="stage-spark" aria-hidden="true">✧</span>${art(state.head, state.body, `${ANIMALS[state.head].name}的头，${ANIMALS[state.body].name}的身体`, 'animal-pop')}<div class="body-indicator"><span>${ANIMALS[state.head].name}的头</span><span>${ANIMALS[state.body].name}的身体</span></div></div>
      <div class="mixer-panel"><h1 tabindex="-1">换一换，变出新朋友</h1><p class="mixer-intro">点一下换头，点一下换身体。</p>${partSelector('head', '选一个头')}${partSelector('body', '选一个身体')}
        <div class="mix-result" aria-live="polite"><div><small>它的名字叫</small><p class="mix-name">${escapeHTML(name)}</p></div><button class="icon-button" type="button" data-action="mix-speak" aria-label="听名字和拼搭说明" title="听一听">${icon('sound')}</button></div>
        <p class="mix-formula">${ANIMALS[state.head].name}的头 ＋ ${ANIMALS[state.body].name}的身体</p>
        ${state.head === state.body ? `<button class="text-button" type="button" data-action="literal">${icon('sparkle')}${state.literal ? '叫它熟悉的名字' : '试试把名字念长一点'}</button>` : ''}
        <p class="mix-explain">${escapeHTML(explanation)}</p><button class="secondary-button mix-random" type="button" data-action="random">${icon('shuffle')}给我一个惊喜组合</button>
      </div></div></div><p class="under-card">${icon('bulb')}这些奇妙组合，都是我们的想象哦。</p></section>`;
}
function mixStyleHTML() {
  return `<div class="mix-style-tabs" role="group" aria-label="选择拼法"><button type="button" data-action="mix-style" data-style="basic" aria-pressed="${state.mixStyle === 'basic'}">${icon('puzzle')}自由换头</button><button type="button" data-action="mix-style" data-style="nested" aria-pressed="${state.mixStyle === 'nested'}">${icon('sparkle')}名字套娃<span>最多 5 层</span></button></div>`;
}
function hasRecordedName(name) { return Object.prototype.hasOwnProperty.call(VOICE_MANIFEST.clips, name); }
function nestedSpeaker(name, label = '听名字') {
  return hasRecordedName(name) ? `<button class="source-name-speaker" type="button" data-action="nest-speak" data-text="${escapeHTML(name)}" aria-label="${escapeHTML(label)}：${escapeHTML(name)}">${icon('sound')}${label}</button>` : '';
}
function nestingLabel(node) { return node.depth ? `${node.depth} 层素材` : '原来的动物'; }
function nestingLimitText(issue) {
  return issue === 'depth' ? '已经 5 层啦，换一组继续玩！' : '这个名字太绕啦，换个短一点的来源。';
}
function nestedPool() {
  const pool = [...starterSources()];
  const seen = new Set(pool.map(node => node.key));
  for (const node of [state.nestTree, ...state.nestHistory].filter(Boolean)) {
    if (!seen.has(node.key)) { pool.push(node); seen.add(node.key); }
  }
  return pool;
}
function setNestedTree(tree, { remember = true } = {}) {
  stopSpeech();
  if (remember && state.nestTree && state.nestTree.key !== tree.key) {
    state.nestUndo = [...state.nestUndo, state.nestTree].slice(-10);
    state.nestHistory = [state.nestTree, ...state.nestHistory.filter(node => node.key !== state.nestTree.key)].slice(0, 6);
  }
  state.nestTree = tree;
  state.nestStage = 'guess'; state.nestWordBuild = null;
  state.nestFeedback = ''; state.nestFocus = ''; state.nestPicker = null;
}
function nestedOriginHTML(node) {
  if (node.kind !== 'mix') return '';
  return `<details class="nested-origin"><summary>展开这一层的来源</summary><div class="nested-origin-parts">${['head', 'body'].map(part => {
    const source = node[`${part}Source`];
    return `<div class="nested-origin-part origin-${part}"><span class="nested-origin-label">${part === 'head' ? '取头' : '取身体'} · ${nestingLabel(source)}</span><strong>${escapeHTML(source.name)}</strong><div class="nested-origin-picture">${art(source.head, source.body, `${source.name}，${ANIMALS[source.head].name}的头和${ANIMALS[source.body].name}的身体`)}</div>${nestedSpeaker(source.name)}${nestedOriginHTML(source)}</div>`;
  }).join('')}</div></details>`;
}
function nestedSourceHTML(part) {
  const source = state.nestTree[`${part}Source`];
  const label = part === 'head' ? '头' : '身体';
  return `<div class="source-card nested-source-card source-for-${part}"><button class="source-card-select" type="button" data-action="nest-focus" data-part="${part}" aria-pressed="${state.nestFocus === part}" aria-label="点亮从这张图取来的${label}"><span class="source-card-tag">从这张取${label}</span>${art(source.head, source.body, `${source.name}，只取${label}`, 'source-animal')}<span class="source-card-name">${escapeHTML(source.name)}</span><span class="nested-source-depth">${nestingLabel(source)}</span><span class="source-card-action">${icon('eye')}点亮${label}</span></button>${nestedSpeaker(source.name, '听来源名字')}<button class="nested-change-source" type="button" data-action="nest-picker" data-part="${part}">换一个来源</button>${nestedOriginHTML(source)}</div>`;
}
function nestedPickerHTML() {
  const part = state.nestPicker;
  if (!part) return '';
  const tree = state.nestTree;
  const candidates = nestedPool();
  const cards = nodes => nodes.map(node => {
    const issue = compositionIssue(part === 'head' ? node : tree.headSource, part === 'body' ? node : tree.bodySource);
    const selected = node.key === tree[`${part}Source`].key;
    const hiddenAnswer = node.key === tree.key && state.nestStage !== 'revealed';
    const displayName = hiddenAnswer ? '还在猜名字的朋友' : node.name;
    return `<button class="nested-pick-card" type="button" data-action="nest-pick" data-key="${escapeHTML(node.key)}" aria-pressed="${selected}"${issue ? ' disabled' : ''}><span class="nested-pick-label">${node.key === tree.key ? '刚拼的这个' : node.round ? `第 ${node.round} 张` : '我的作品'}</span>${art(node.head, node.body, `${displayName}，${ANIMALS[node.head].name}的头和${ANIMALS[node.body].name}的身体`)}<strong>${escapeHTML(displayName)}</strong><small>${nestingLabel(node)}</small>${issue ? `<span class="nested-pick-limit">${issue === 'depth' ? '会超过 5 层' : '名字会太长'}</span>` : selected ? '<span class="nested-pick-selected">正在用</span>' : ''}</button>`;
  }).join('');
  return `<section class="nested-picker" aria-label="选择${part === 'head' ? '头' : '身体'}的来源"><div class="nested-picker-heading"><div><h2 tabindex="-1">选一张，取它的${part === 'head' ? '头' : '身体'}</h2><p>另一张来源卡保持原样。</p></div><button class="icon-button" type="button" data-action="nest-picker-close" aria-label="收起来源选择">${icon('close')}</button></div><div class="nested-picker-grid">${cards(candidates.slice(0, 9))}</div>${candidates.length > 9 ? `<h3>刚才拼过的，也能用</h3><div class="nested-picker-grid nested-recent-grid">${cards(candidates.slice(9))}</div>` : ''}<p class="nested-picker-note">灰色卡片会超过 5 层，或让名字超过 ${MAX_NAME_LENGTH} 个字。</p></section>`;
}
function nestedChallengeHTML() {
  const tree = state.nestTree;
  const stage = state.nestStage;
  const revealed = stage === 'revealed';
  const builder = stage === 'build' ? wordBuilderHTML(state.nestWordBuild, 'nested') : '';
  const hint = stage === 'hint' ? `<aside class="observation-hint nested-hint"><div class="hint-heading"><span>${icon('bulb')}把两个完整名字接起来</span></div><p tabindex="-1">先读绿色来源，再接一个“头”，最后读金色来源。</p><p>点来源卡，看看哪一部分被拿过来。来源本身的名字也要全部保留哦。</p></aside>` : '';
  const answer = revealed ? `<div class="answer-reveal nested-answer" role="status" aria-live="polite"><div class="feedback-title">${icon('star', true)}绕过来啦，你拼对了！</div><p class="revealed-name" tabindex="-1">${escapeHTML(tree.name)}</p>${nestedSpeaker(tree.name, '听完整名字')}<div class="nested-name-formula" aria-label="完整名字的两张来源"><span class="formula-head"><small>取头卡的完整名字</small>${escapeHTML(tree.headSource.name)}</span><b>＋ 头 ＋</b><span class="formula-body"><small>取身体卡的完整名字</small>${escapeHTML(tree.bodySource.name)}</span></div>${nestedOriginHTML(tree)}</div>` : '';
  const actions = revealed ? `<button class="primary-button" type="button" data-action="nest-random">${icon('shuffle')}同样 ${tree.depth} 层，再猜一组</button>` : stage === 'guess'
    ? `<div class="guess-actions"><button class="primary-button" type="button" data-action="nest-build">${icon('puzzle')}我来拼名字</button><button class="secondary-button" type="button" data-action="nest-hint">${icon('bulb')}给我一点提示</button></div>`
    : stage === 'hint' ? `<button class="primary-button" type="button" data-action="nest-build">${icon('puzzle')}${state.nestWordBuild?.selected.length ? '接着拼名字' : '给我词块，我来拼'}</button>`
      : `<button class="text-button" type="button" data-action="nest-hint">${icon('bulb')}再看看提示</button>`;
  const headIssue = compositionIssue(tree, tree.bodySource);
  const bodyIssue = compositionIssue(tree.headSource, tree);
  return `<div class="nested-challenge" data-nest-stage="${stage}"><ol class="quiz-steps" aria-label="猜一猜，找线索，拼名字">${['猜一猜', '找线索', '拼名字'].map((label, index) => `<li class="quiz-step ${!revealed && index === ['guess', 'hint', 'build'].indexOf(stage) ? 'is-current' : ''}"><span class="quiz-step-icon">${icon(['eye', 'bulb', 'puzzle'][index])}</span><span>${label}</span></li>`).join('')}</ol><h2>${revealed ? '这个名字，你记住了吗？' : '它的完整名字是什么？'}</h2>${!revealed ? '<p class="question-instruction">先看两张来源卡，自己说一说。再把完整名字一块一块拼出来。</p>' : ''}${hint}${builder}${state.nestFeedback ? `<p class="feedback word-feedback" role="status" aria-live="polite">${escapeHTML(state.nestFeedback)}</p>` : ''}${answer}<div class="nested-guess-actions">${actions}</div><section class="nested-promote"><h3>把这个结果，再拿来拼</h3><div class="nested-promote-buttons"><button class="secondary-button" type="button" data-action="nest-promote" data-part="head"${headIssue ? ' disabled' : ''}>拿它的头，再套一层</button><button class="secondary-button" type="button" data-action="nest-promote" data-part="body"${bodyIssue ? ' disabled' : ''}>拿它的身体，再套一层</button></div><p>${headIssue && bodyIssue ? nestingLimitText(headIssue) : headIssue || bodyIssue ? '灰色按钮会让名字太长，换短一点的来源再试试。' : '把它放进选中的来源卡，另一张保持原样。'}</p></section></div>`;
}
function nestedMixHTML() {
  if (!state.nestTree) setNestedTree(randomComposition(2), { remember: false });
  const tree = state.nestTree;
  return `<section class="nested-screen screen-enter"><div class="topline">${modeTabs('mix')}<span class="progress-text">我的名字魔法</span></div>${mixStyleHTML()}<header class="nested-heading"><div><h1 tabindex="-1">名字套娃，<span>考考注意力</span></h1><p>拼好的朋友还能继续拼。${escapeHTML(playerCopy.address)}试试能记住几层？</p></div><span class="nested-depth-badge">现在 ${tree.depth} 层<span>最多 ${MAX_NESTING} 层</span></span></header><div class="nested-toolbar"><div class="nested-levels"><span>随机叠几层？</span><div role="group" aria-label="选择随机组合层数">${Array.from({ length: MAX_NESTING }, (_, index) => `<button type="button" data-action="nest-level" data-depth="${index + 1}" aria-pressed="${tree.depth === index + 1}" aria-label="随机拼 ${index + 1} 层">${index + 1}</button>`).join('')}</div></div><div class="nested-tools"><button class="secondary-button" type="button" data-action="nest-random">${icon('shuffle')}随机交叉</button><button class="text-button" type="button" data-action="nest-swap">交换两个来源</button><button class="text-button" type="button" data-action="nest-undo"${state.nestUndo.length ? '' : ' disabled'}>退回上一步</button></div></div>${nestedPickerHTML()}<div class="game-card nested-game-card"><div class="game-layout"><div class="nested-stage"><p class="source-stage-title">点来源卡，看看取了哪一部分</p><div class="source-cards">${nestedSourceHTML('head')}${nestedSourceHTML('body')}</div><p class="source-image-note">淡色部分留下，亮色部分拿过来。</p><div class="source-result ${state.nestFocus ? `is-lit-${state.nestFocus}` : ''}"><p class="source-result-title">拼到一起 ↓</p>${art(tree.head, tree.body, '两张来源图组成的一个头和一个身体', 'nested-result-animal')}<div class="source-result-legend"><span>从绿色卡取头</span><span>从金色卡取身体</span></div></div><p class="nested-picture-rule">名字可以套娃，图里一直只有一个头和一个身体。</p></div>${nestedChallengeHTML()}</div></div><details class="nested-rules"><summary>套娃怎么算层数？</summary><p>原来的猫、猫头鹰和鹰是 0 层。拼一次是 1 层，再把拼好的动物作为来源，就能继续往上叠。两张来源中较深的层数，再加 1，就是新层数。</p><p>第 11、12 轮的组合都是 2 层。这里左右两张都能自由换，也能选自己刚拼过的作品。</p><p>最多 ${MAX_NESTING} 层、${MAX_NAME_LENGTH} 个字。长名字分段看，能少一点“脑袋打结”！</p></details></section>`;
}
function handleNestedAction(action, button) {
  if (state.mode !== 'mix' || state.mixStyle !== 'nested' || !state.nestTree) return;
  const tree = state.nestTree;
  const part = button.dataset.part;
  if (action === 'nest-speak') {
    if (hasRecordedName(button.dataset.text)) say(button.dataset.text, { force: true });
    return;
  }
  if (action === 'nest-focus') {
    if (!['head', 'body'].includes(part)) return;
    state.nestFocus = part; render();
    $(`[data-action="nest-focus"][data-part="${part}"]`)?.focus({ preventScroll: true });
    say(part === 'head' ? QUIZ_SPEECH.sourceHead : QUIZ_SPEECH.sourceBody, { force: true }); return;
  }
  if (action === 'nest-picker' || action === 'nest-picker-close') {
    if (action === 'nest-picker' && !['head', 'body'].includes(part)) return;
    const previous = state.nestPicker;
    state.nestPicker = action === 'nest-picker' ? part : null;
    render();
    $(state.nestPicker ? '.nested-picker h2' : `[data-action="nest-picker"][data-part="${previous}"]`)?.focus(); return;
  }
  if (action === 'nest-hint') {
    if (state.nestStage === 'revealed') return;
    stopSpeech(); state.nestStage = 'hint'; state.nestFeedback = ''; render(); $('.nested-hint p')?.focus({ preventScroll: true }); return;
  }
  if (action === 'nest-build') {
    if (state.nestStage === 'revealed' || state.nestStage === 'build') return;
    stopSpeech();
    if (!state.nestWordBuild) state.nestWordBuild = createWordBuilder(nestedRoots(tree));
    state.nestStage = 'build'; state.nestFeedback = ''; render();
    $('[data-action="word-pick"]:not(:disabled)')?.focus({ preventScroll: true });
    say(SPEECH.build); return;
  }
  let next;
  let focusSelector = `[data-action="${action}"]`;
  if (action === 'nest-random' || action === 'nest-level') {
    const depth = action === 'nest-level' ? Number(button.dataset.depth) : tree.depth;
    if (!Number.isInteger(depth) || depth < 1 || depth > MAX_NESTING) return;
    next = randomComposition(depth, { previousTree: tree });
    if (action === 'nest-level') focusSelector += `[data-depth="${depth}"]`;
  } else if (action === 'nest-undo') {
    if (!state.nestUndo.length) return;
    next = state.nestUndo.pop();
    setNestedTree(next, { remember: false }); render(); $('[data-action="nest-undo"]')?.focus({ preventScroll: true }); return;
  } else if (action === 'nest-swap' || action === 'nest-promote' || action === 'nest-pick') {
    let head = tree.headSource; let body = tree.bodySource;
    if (action === 'nest-swap') { [head, body] = [body, head]; }
    else if (action === 'nest-promote') {
      if (!['head', 'body'].includes(part)) return;
      if (part === 'head') head = tree; else body = tree;
      focusSelector = `[data-action="nest-focus"][data-part="${part}"]`;
    } else {
      if (!['head', 'body'].includes(state.nestPicker)) return;
      const source = nestedPool().find(node => node.key === button.dataset.key);
      if (!source) return;
      if (state.nestPicker === 'head') head = source; else body = source;
      focusSelector = `[data-action="nest-picker"][data-part="${state.nestPicker}"]`;
    }
    const issue = compositionIssue(head, body);
    if (issue) { toast(nestingLimitText(issue)); return; }
    next = compose(head, body);
    if (next.key === tree.key) {
      if (action === 'nest-pick') { state.nestPicker = null; render(); $(focusSelector)?.focus(); }
      else toast('这两张来源一样，换一张再试试。');
      return;
    }
  } else return;
  setNestedTree(next); render(); $(focusSelector)?.focus({ preventScroll: !['nest-pick', 'nest-promote'].includes(action) });
}
function finishHTML() {
  return `<section class="finish-screen screen-enter"><span class="eyebrow">${icon('sparkle')}名字魔法师，完成啦</span><div class="finish-art">${art('cat', 'owl', '戴着小星星的猫头猫头鹰')}<span class="medal" aria-hidden="true">${icon('star', true)}</span></div><h1 tabindex="-1">小小脑袋，大大想象！</h1><p>${escapeHTML(playerCopy.address)}你完成了 ${LESSONS.length} 轮，发现了好多新名字。<br>再听听三位老朋友的英文名字吧。</p><div class="finish-stars" aria-label="收获${LESSONS.length}颗好奇心小星星">${Array.from({ length: LESSONS.length }, () => icon('star', true)).join('')}</div>
    <section class="english-invitation" aria-label="通关后的英语小彩蛋"><h2>再带走 3 个英文单词</h2><p>点小动物听名字，再一起拼字母、读句子。</p><div class="english-mini-friends">${ENGLISH_WORDS.map(word => `<button type="button" data-action="english" data-word="${word.id}" aria-label="学习${word.meaning}的英文：${word.word}">${art(word.id, word.id, `一只${word.meaning}`)}<strong lang="en">${word.word}</strong><span>${word.meaning}</span></button>`).join('')}</div><button class="primary-button" type="button" data-action="english">${icon('sound')}学 3 个英文单词</button></section>
    <div class="finish-actions"><button class="secondary-button" type="button" data-action="mix">${icon('puzzle')}去拼我的新朋友</button><button class="secondary-button" type="button" data-action="restart">再猜一遍</button></div><button class="bonus-button" data-action="bonus" type="button">${icon('sparkle')}和大人玩绕口令彩蛋</button></section>`;
}
function englishTopline(label) {
  return `<div class="topline english-topline"><span class="eyebrow">${icon('sparkle')}英语小彩蛋</span><span class="progress-text">${label}</span></div>`;
}
function englishHTML() {
  const word = ENGLISH_WORDS[state.englishIndex];
  return `<section class="english-screen screen-enter">${englishTopline(`${state.englishIndex + 1} / ${ENGLISH_WORDS.length} 个词`)}
    <div class="english-heading"><h1 tabindex="-1">老朋友，英文叫什么？</h1><p>听一听，跟着念。今天只学三个词。</p></div>
    <div class="english-word-tabs" role="group" aria-label="选择要学的英文单词">${ENGLISH_WORDS.map((item, index) => `<button type="button" data-action="english-word" data-index="${index}" aria-pressed="${index === state.englishIndex}"><strong lang="en">${item.word}</strong><span>${item.meaning}</span></button>`).join('')}</div>
    <article class="english-word-card" aria-label="${word.word}，${word.meaning}"><div class="english-word-picture">${art(word.id, word.id, `一只${word.meaning}`)}<div><h2 lang="en">${word.word}</h2><p>${word.meaning}</p></div><button class="primary-button" type="button" data-action="english-speak" data-kind="speech">${icon('sound')}听单词，跟着念</button></div>
      <div class="english-word-practice"><section class="english-spelling"><h3><span>1</span>拼字母，再读单词</h3><div class="english-letters" lang="en" aria-label="${word.letters.join(' ')}">${word.letters.map(letter => `<span>${letter}</span>`).join('')}</div><button class="secondary-button" type="button" data-action="english-speak" data-kind="spelling">${icon('sound')}听字母拼写</button><p>先一个字母一个字母念，最后读出整个词。</p></section>
      <section class="english-sentence"><h3><span>2</span>放进一句话</h3><p class="english-sentence-text" lang="en">${escapeHTML(word.sentence)}</p><p class="english-translation">${word.translation}</p><button class="secondary-button" type="button" data-action="english-speak" data-kind="sentence">${icon('sound')}读小句子</button></section></div>
    </article>
    <div class="english-bottom-actions"><button class="primary-button" type="button" data-action="english-next">${state.englishIndex < ENGLISH_WORDS.length - 1 ? '我跟读好啦，下一位' : '去玩听音找朋友'}${icon('sparkle')}</button><button class="text-button" type="button" data-action="english-test">听音找朋友</button></div>
    <details class="english-parent-note"><summary>给大人的发音小提示</summary><p><strong lang="en">${word.word} <span class="english-ipa">${word.ipa}</span></strong></p><p>${word.soundHint}</p><p>“听字母拼写”读的是字母名称，帮助记住拼写；单词怎么发音，请模仿“听单词”。先听整词、再跟读，暂时不用记音标。</p><a href="${word.source}" target="_blank" rel="noopener noreferrer">查看词典发音</a></details>
    <button class="english-return text-button" type="button" data-action="finish">收好我的小星星</button>
  </section>`;
}
function englishQuizWord() { return ENGLISH_WORDS.find(word => word.id === state.englishOrder[state.englishQuizIndex]); }
function englishTestHTML() {
  const word = englishQuizWord();
  return `<section class="english-screen english-test-screen screen-enter">${englishTopline(`${state.englishQuizIndex + 1} / ${ENGLISH_WORDS.length} 次找朋友`)}<div class="english-heading"><h1 tabindex="-1">听声音，找朋友</h1><p>先听英文名字，再点对应的小动物。</p></div>
    <div class="english-listening-card"><span class="english-listening-symbol" aria-hidden="true">${icon('sound')}</span><button class="primary-button" type="button" data-action="english-listen">${icon('sound')}${state.englishHeard ? '再听一遍' : '听一听，是谁呀？'}</button><p>可以听很多遍，慢慢找。</p></div>
    ${state.englishHeard ? `<div class="english-picture-choices" role="group" aria-label="选择听到的小动物">${state.englishOptions.map(id => {
      const item = ENGLISH_WORDS.find(entry => entry.id === id);
      return `<button type="button" class="english-picture-choice ${state.englishSelected === id ? state.englishCorrect ? 'is-correct' : 'is-try' : ''}" data-action="english-answer" data-animal="${id}" aria-label="选择${item.meaning}"${state.englishCorrect ? ' disabled' : ''}>${art(id, id, `一只${item.meaning}`)}<span>${item.meaning}</span>${state.englishCorrect && state.englishSelected === id ? icon('check') : ''}</button>`;
    }).join('')}</div>` : `<p class="english-listen-first">点小喇叭后，三位朋友就会出现。</p>`}
    <div class="english-test-feedback" role="status" aria-live="polite">${state.englishCorrect ? `${icon('star', true)}<span>找到了！<strong lang="en">${word.word}</strong> · ${word.meaning}</span>` : escapeHTML(state.englishFeedback)}</div>
    ${state.englishCorrect ? `<button class="primary-button english-test-next" type="button" data-action="english-test-next">${state.englishQuizIndex < ENGLISH_WORDS.length - 1 ? '再找一位朋友' : '收下英文小星星'}${icon('sparkle')}</button>` : ''}
    <button class="english-return text-button" type="button" data-action="english">再学一遍三个词</button></section>`;
}
function englishDoneHTML() {
  return `<section class="finish-screen english-done-screen screen-enter"><span class="eyebrow">${icon('star', true)}三个英文朋友，都找到啦</span><h1 tabindex="-1">${escapeHTML(playerCopy.address)}读给家人听吧！</h1><p>点小喇叭再听一次，也可以自己说一说。</p><div class="english-mini-friends">${ENGLISH_WORDS.map(word => `<button type="button" data-action="english-repeat" data-word="${word.id}" aria-label="再听${word.word}">${art(word.id, word.id, `一只${word.meaning}`)}<strong lang="en">${word.word}</strong><span>${word.meaning}</span>${icon('sound')}</button>`).join('')}</div><div class="finish-actions"><button class="primary-button" type="button" data-action="english-test">${icon('sound')}再听一轮</button><button class="secondary-button" type="button" data-action="english">再学一遍</button></div><button class="english-return text-button" type="button" data-action="finish">收好我的小星星</button></section>`;
}
function shuffledEnglishIds() {
  const result = ENGLISH_WORDS.map(word => word.id);
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}
function resetEnglishQuestion() {
  state.englishHeard = false; state.englishCorrect = false; state.englishSelected = null; state.englishFeedback = ''; state.englishOptions = shuffledEnglishIds();
}
function startEnglishTest() {
  stopSpeech(); state.mode = 'english-test'; state.englishQuizIndex = 0; state.englishOrder = shuffledEnglishIds(); resetEnglishQuestion(); render({ focus: true, scroll: true });
}
function bonusHTML() {
  const q = BONUS[state.bonus];
  return `<section class="screen-enter"><div class="topline"><span class="eyebrow">${icon('sparkle')}亲子绕口令彩蛋</span><span class="progress-text">${state.bonus + 1} / ${BONUS.length}</span></div><div class="game-card"><div class="game-layout"><div class="animal-stage"><span class="stage-label">怎么还是一只猫？</span>${art('cat', 'cat', '一只普通的猫')}<span class="stage-footnote">名字越来越长，猫咪还是猫咪</span></div><div class="question-panel"><p class="question-kicker">分成三段，慢慢念</p><h1 tabindex="-1">${state.bonus ? '名字还能再长一点？' : '普通猫，也有长名字！'}</h1><p class="question-instruction">这次，把来源的名字都保留下来。</p><div class="bonus-answer">${escapeHTML(q.answer)}</div>${partsHTML(q.segments)}<p class="bonus-breakdown">拿<strong>${escapeHTML(q.sources.head.name)}</strong>的头，<br>加上<strong>${escapeHTML(q.sources.body.name)}</strong>的身体。</p><p class="question-instruction">${escapeHTML(q.explanation)}</p><div class="bonus-controls"><button class="primary-button" type="button" data-action="bonus-speak">${icon('sound')}分段读给我听</button>${state.bonus < BONUS.length - 1 ? `<button class="secondary-button" type="button" data-action="bonus-next">再长一点</button>` : `<button class="secondary-button" type="button" data-action="mix">自己拼一拼</button>`}</div><button class="text-button" data-action="finish" type="button">收好彩蛋</button></div></div></div></section>`;
}
function prepareCurrentSpeech() {
  // Fetch only the current interaction and its likely next step. Preparation
  // never speaks or renders a name; a real tap still calls play synchronously.
  let lines = [];
  if (state.mode === 'home') {
    const nextRound = state.completed < LESSONS.length ? state.completed : 0;
    lines = [SPEECH.welcome, SPEECH.test, SPEECH.cat, SPEECH.owl, '鹰', LESSONS[nextRound].speech];
  } else if (state.mode === 'quiz') {
    const q = LESSONS[state.round];
    if (state.answered) {
      lines = [q.explanation, q.answer, LESSONS[state.round + 1]?.speech || SPEECH.finish];
    } else if (state.quizStage === 'build') {
      lines = [...new Set((state.wordBuild?.bank || []).map(word => word.text).filter(hasRecordedName)), q.explanation, QUIZ_SPEECH.retryBuild, q.hint];
    } else if (state.quizStage === 'hint') {
      const doneCue = q.sources ? QUIZ_SPEECH.sourceBothBuilt : QUIZ_SPEECH.bothBuilt;
      lines = [q.hint, SPEECH.build, state.hintStep === 'head' ? QUIZ_SPEECH.lookHead : state.hintStep === 'body' ? QUIZ_SPEECH.lookBody : doneCue];
      lines.push(...(state.hintStep === 'head' ? [QUIZ_SPEECH.headFound, QUIZ_SPEECH.retryHead, QUIZ_SPEECH.lookBody, doneCue, QUIZ_SPEECH.retryBody] : [doneCue, QUIZ_SPEECH.retryBody]));
    } else {
      lines = [q.speech, q.hint, SPEECH.build, QUIZ_SPEECH.lookHead];
    }
    if (q.sources) lines.push(q.sources.head.name, q.sources.body.name, QUIZ_SPEECH.sourceHead, QUIZ_SPEECH.sourceBody);
  } else if (state.mode === 'mix') {
    if (state.mixStyle === 'nested' && state.nestTree) {
      lines = [state.nestTree.headSource.name, state.nestTree.bodySource.name, QUIZ_SPEECH.sourceHead, QUIZ_SPEECH.sourceBody];
      if (state.nestStage === 'build' && state.nestWordBuild) lines.push(...state.nestWordBuild.bank.map(word => word.text), SPEECH.build, QUIZ_SPEECH.retryBuild);
      if (state.nestStage === 'revealed') lines.push(state.nestTree.name);
      lines = lines.filter(hasRecordedName);
    } else lines = [SPEECH.mix, makeName(state.head, state.body, { literal: state.literal }), explainMix(state.head, state.body, { literal: state.literal })];
  } else if (state.mode === 'bonus') {
    lines = [bonusSpeech(BONUS[state.bonus])];
  } else if (state.mode === 'finish') {
    lines = [SPEECH.finish, SPEECH.mix, ...englishSpeechLines()];
  } else if (state.mode === 'english') {
    const current = ENGLISH_WORDS[state.englishIndex];
    const next = ENGLISH_WORDS[state.englishIndex + 1];
    lines = [current.speech, current.spelling, current.sentence];
    if (next) lines.push(next.speech, next.spelling, next.sentence);
  } else if (state.mode === 'english-test' || state.mode === 'english-done') {
    lines = ENGLISH_WORDS.map(word => word.speech);
  }
  prepareSpeech(lines);
}
function render({ focus = false, scroll = false } = {}) {
  app.innerHTML = ({ home: homeHTML, quiz: quizHTML, mix: mixHTML, finish: finishHTML, bonus: bonusHTML, english: englishHTML, 'english-test': englishTestHTML, 'english-done': englishDoneHTML }[state.mode] || homeHTML)();
  updateHeader();
  prepareCurrentSpeech();
  if (focus) $('main h1')?.focus({ preventScroll: true });
  if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
}
function resetRound() { state.answered = false; state.wordBuild = null; state.feedback = ''; state.quizStage = 'guess'; state.hintRequested = false; state.hintStep = 'head'; state.hintAttempt = null; state.hintFeedback = ''; state.sourceFocus = ''; }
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
function completeAnswer() {
  if (state.mode !== 'quiz' || state.answered || state.quizStage !== 'build') return;
  const q = LESSONS[state.round];
  if (!isWordAnswer(state.wordBuild, q.answer)) return;
  state.answered = true;
  state.feedback = '';
  state.completed = Math.max(state.completed, state.round + 1);
  if (state.completed === LESSONS.length) state.englishUnlocked = true;
  saveProgress();
  render();
  $('.revealed-name')?.focus({ preventScroll: true });
  celebrate();
  say(q.explanation);
}
function openHelp() {
  stopSpeech();
  prepareSpeech([SPEECH.test]);
  lastFocusedElement = document.activeElement;
  const dialog = $('#help-dialog');
  syncPlayerForm();
  $('#player-form-status').textContent = '';
  updateVoiceInfo();
  if (!dialog.open) dialog.showModal();
}
function closeHelp() { stopSpeech(); $('#help-dialog').close(); lastFocusedElement?.focus(); }
$('#help-button').innerHTML = icon('help');
$('#close-help').innerHTML = icon('close');
$('#copy-player-link').innerHTML = icon('copy');
$('#help-button').addEventListener('click', openHelp);
$('#about-button').addEventListener('click', openHelp);
$('#close-help').addEventListener('click', closeHelp);
$('#close-help-primary').addEventListener('click', closeHelp);
$('#help-dialog').addEventListener('cancel', stopSpeech);
$('#audio-retry').addEventListener('click', () => narrator.retry());
$('#audio-settings').addEventListener('click', openHelp);
$('#audio-dismiss').addEventListener('click', stopSpeech);
$('#voice-test').addEventListener('click', () => say(SPEECH.test, { force: true }));
$('#device-voice-test').addEventListener('click', () => narrator.speak(`${personalization.name ? `${personalization.spokenName}，` : ''}${SPEECH.test}`, { device: true, fallbackText: SPEECH.test }));
$('#player-name').addEventListener('input', updatePlayerForm);
$('#player-personal-voice').addEventListener('change', updatePlayerForm);
$('#player-say').addEventListener('input', updatePlayerForm);
$('#player-form').addEventListener('submit', event => {
  event.preventDefault();
  const profile = currentProfileForm();
  if (!profile) return;
  applyPersonalization(profile);
  $('#player-form-status').textContent = personalization.name ? `已换成${personalization.name}的专属游戏。` : '已切回通用版。';
});
$('#player-generic').addEventListener('click', () => {
  applyPersonalization({ name: '' });
  $('#player-form-status').textContent = '已切回通用版，链接里也没有名字啦。';
});
$('#copy-player-link').addEventListener('click', copyPlayerLink);
$('#player-voice-preview').addEventListener('click', () => {
  const profile = currentProfileForm();
  if (!profile) return;
  stopSpeech();
  const request = greetingRequest(SPEECH.test, profile);
  narrator.speak(request.text, request.options);
});
$('#help-dialog').addEventListener('click', event => { if (event.target === $('#help-dialog')) { const box = event.target.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeHelp(); } });
$('#home-button').addEventListener('click', () => { stopSpeech(); state.mode = 'home'; render({ scroll: true }); });
$('#sound-button').addEventListener('click', () => {
  state.sound = !state.sound;
  saveProgress();
  updateHeader();
  if (state.sound) say(SPEECH.welcome, { force: true });
  else { stopSpeech(); toast('自动语音已关闭，仍可以点小喇叭听。'); }
});
app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  if (action.startsWith('word-')) { handleWordAction(action, button); return; }
  if (action === 'mix-style') {
    if (state.mode !== 'mix' || !['basic', 'nested'].includes(button.dataset.style)) return;
    stopSpeech(); state.mixStyle = button.dataset.style;
    render({ focus: true }); return;
  }
  if (action.startsWith('nest-')) { handleNestedAction(action, button); return; }
  if (action === 'english') {
    if (!englishIsUnlocked()) return;
    stopSpeech(); state.mode = 'english';
    state.englishIndex = Math.max(0, ENGLISH_WORDS.findIndex(word => word.id === button.dataset.word));
    render({ focus: true, scroll: true });
    if (button.dataset.word) sayEnglish(ENGLISH_WORDS[state.englishIndex].speech);
    return;
  }
  if (action === 'english-word') {
    const index = Number(button.dataset.index);
    if (state.mode !== 'english' || !Number.isInteger(index) || !ENGLISH_WORDS[index]) return;
    stopSpeech(); state.englishIndex = index; render();
    $(`[data-action="english-word"][data-index="${index}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (action === 'english-speak') {
    const kind = button.dataset.kind;
    if (state.mode !== 'english' || !['speech', 'spelling', 'sentence'].includes(kind)) return;
    sayEnglish(ENGLISH_WORDS[state.englishIndex][kind]); return;
  }
  if (action === 'english-next') {
    if (state.mode !== 'english') return;
    if (state.englishIndex === ENGLISH_WORDS.length - 1) startEnglishTest();
    else { stopSpeech(); state.englishIndex += 1; render({ focus: true, scroll: true }); }
    return;
  }
  if (action === 'english-test') {
    if (!englishIsUnlocked() || !['english', 'english-test', 'english-done'].includes(state.mode)) return;
    startEnglishTest(); return;
  }
  if (action === 'english-listen') {
    if (state.mode !== 'english-test') return;
    stopSpeech();
    // Failed/blocked playback never unlocks the pictures. The actual media
    // playing event does; speak/play still run synchronously inside this tap.
    if (!state.englishHeard) englishListenRequest = { index: state.englishQuizIndex, id: englishQuizWord().id };
    sayEnglish(englishQuizWord().speech, { listeningQuestion: true }); return;
  }
  if (action === 'english-answer') {
    const id = button.dataset.animal;
    if (state.mode !== 'english-test' || !state.englishHeard || state.englishCorrect || !state.englishOptions.includes(id)) return;
    state.englishSelected = id; state.englishCorrect = id === englishQuizWord().id;
    state.englishFeedback = state.englishCorrect ? '' : '还不是这位，再听一遍，慢慢找。';
    render();
    if (state.englishCorrect) { $('[data-action="english-test-next"]')?.focus({ preventScroll: true }); sayEnglish(englishQuizWord().speech); }
    else $(`[data-action="english-answer"][data-animal="${id}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (action === 'english-test-next') {
    if (state.mode !== 'english-test' || !state.englishCorrect) return;
    stopSpeech();
    if (state.englishQuizIndex < ENGLISH_WORDS.length - 1) { state.englishQuizIndex += 1; resetEnglishQuestion(); }
    else { state.mode = 'english-done'; celebrate(); }
    render({ focus: true, scroll: true }); return;
  }
  if (action === 'english-repeat') {
    if (state.mode !== 'english-done') return;
    const word = ENGLISH_WORDS.find(item => item.id === button.dataset.word);
    if (word) sayEnglish(word.speech);
    return;
  }
  if (action === 'speak') { say(button.dataset.text, { force: true }); return; }
  if (action === 'start') { start(); return; }
  if (action === 'restart') { start(true); return; }
  if (action === 'quiz') {
    if (state.mode === 'quiz') return;
    if (state.completed === LESSONS.length) { state.mode = 'finish'; stopSpeech(); render({ focus: true, scroll: true }); }
    else start();
    return;
  }
  if (action === 'mix') { stopSpeech(); state.mode = 'mix'; render({ focus: true, scroll: true }); say(SPEECH.mix); return; }
  if (action === 'question') { say(LESSONS[state.round].speech, { force: true }); return; }
  if (action === 'source-part') {
    const part = button.dataset.sourcePart;
    if (state.mode !== 'quiz' || !LESSONS[state.round].sources || !['head', 'body'].includes(part)) return;
    state.sourceFocus = part;
    render();
    $(`[data-action="source-part"][data-source-part="${part}"]`)?.focus({ preventScroll: true });
    say(part === 'head' ? QUIZ_SPEECH.sourceHead : QUIZ_SPEECH.sourceBody, { force: true });
    return;
  }
  if (action === 'hint') {
    if (state.mode !== 'quiz' || state.answered || state.quizStage === 'hint') return;
    state.quizStage = 'hint'; state.hintRequested = true; state.feedback = ''; state.sourceFocus = ''; render();
    $('.observation-hint p')?.focus({ preventScroll: true });
    say(LESSONS[state.round].hint, { force: true }); return;
  }
  if (action === 'hint-part') {
    if (state.mode !== 'quiz' || state.answered || state.quizStage !== 'hint' || state.hintStep === 'done') return;
    const { partKind, animal } = button.dataset;
    if (partKind !== state.hintStep || !['head', 'body'].includes(partKind) || !ids.includes(animal)) return;
    state.sourceFocus = '';
    const correct = animal === LESSONS[state.round][partKind];
    if (correct) {
      state.hintAttempt = null;
      state.hintStep = partKind === 'head' ? 'body' : 'done';
      state.hintFeedback = partKind === 'head' ? QUIZ_SPEECH.headFound : LESSONS[state.round].sources ? QUIZ_SPEECH.sourceBothBuilt : QUIZ_SPEECH.bothBuilt;
    } else {
      state.hintAttempt = animal;
      state.hintFeedback = partKind === 'head' ? QUIZ_SPEECH.retryHead : QUIZ_SPEECH.retryBody;
    }
    render();
    if (correct) $(state.hintStep === 'done' ? '.build-button' : '.part-hint-heading h2')?.focus({ preventScroll: true });
    else $(`[data-action="hint-part"][data-animal="${animal}"]`)?.focus({ preventScroll: true });
    say(state.hintFeedback);
    return;
  }
  if (action === 'build') {
    if (state.mode !== 'quiz' || state.answered || state.quizStage === 'build') return;
    stopSpeech();
    if (!state.wordBuild) state.wordBuild = createWordBuilder(lessonRoots(LESSONS[state.round]));
    state.quizStage = 'build'; state.feedback = ''; render();
    $('[data-action="word-pick"]:not(:disabled)')?.focus({ preventScroll: true });
    say(SPEECH.build); return;
  }
  if (action === 'next') {
    if (!state.answered) return;
    stopSpeech();
    if (state.round < LESSONS.length - 1) { state.round += 1; resetRound(); render({ focus: true, scroll: true }); say(LESSONS[state.round].speech); }
    else { state.mode = 'finish'; render({ focus: true, scroll: true }); celebrate(); say(SPEECH.finish); }
    return;
  }
  if (action === 'part') {
    const { part, animal } = button.dataset;
    if (state.mode !== 'mix' || state.mixStyle !== 'basic' || !['head', 'body'].includes(part) || !ids.includes(animal)) return;
    stopSpeech(); state[part] = animal; state.literal = false; render();
    $(`[data-part="${part}"][data-animal="${animal}"]`)?.focus({ preventScroll: true });
    announceMix(); return;
  }
  if (action === 'random') {
    if (state.mode !== 'mix' || state.mixStyle !== 'basic') return;
    const current = ids.indexOf(state.head) * ids.length + ids.indexOf(state.body);
    const next = (current + 1 + Math.floor(Math.random() * 8)) % 9;
    state.head = ids[Math.floor(next / 3)]; state.body = ids[next % 3]; state.literal = false;
    stopSpeech(); render(); $('[data-action="random"]')?.focus({ preventScroll: true }); announceMix(); return;
  }
  if (action === 'mix-speak') { if (state.mode === 'mix' && state.mixStyle === 'basic') say(explainMix(state.head, state.body, { literal: state.literal }), { force: true, slow: true }); return; }
  if (action === 'literal') { if (state.mode !== 'mix' || state.mixStyle !== 'basic') return; state.literal = !state.literal; render(); $('[data-action="literal"]')?.focus({ preventScroll: true }); say(makeName(state.head, state.body, { literal: state.literal })); return; }
  if (action === 'bonus') { stopSpeech(); state.bonus = 0; state.mode = 'bonus'; render({ focus: true, scroll: true }); return; }
  if (action === 'bonus-next') { stopSpeech(); state.bonus = Math.min(state.bonus + 1, BONUS.length - 1); render({ focus: true, scroll: true }); return; }
  if (action === 'bonus-speak') { say(bonusSpeech(BONUS[state.bonus]), { force: true, slow: true }); return; }
  if (action === 'finish') { stopSpeech(); state.mode = 'finish'; render({ focus: true, scroll: true }); }
});
app.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const button = event.target.closest('button[data-action="word-return"]');
  if (!button) return;
  event.preventDefault();
  handleWordAction('word-move', { dataset: { ...button.dataset, delta: event.key === 'ArrowLeft' ? '-1' : '1' } });
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSpeech(); });
window.addEventListener('pagehide', stopSpeech);
window.addEventListener('popstate', () => applyPersonalization(readPersonalization(window.location.search), { updateURL: false }));
updateIdentity();
syncPlayerForm();
render();
updateVoiceInfo();
