// Compatibility-focused unit tests. No browser, network, or external packages.
// Run with: node --test scripts/test-audio-player.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// The repository serves public/play/cat-owl; the local build lives in dist.
// Resolve from this file rather than the caller's working directory.
const moduleCandidates = [
  new URL('../public/play/cat-owl/audio-player.js', import.meta.url),
  new URL('../dist/audio-player.js', import.meta.url),
];
const audioModule = moduleCandidates.find(candidate => existsSync(candidate));
if (!audioModule) {
  throw new Error(`Audio player module not found. Checked: ${moduleCandidates.map(url => url.pathname).join(', ')}`);
}
const { chooseChineseVoice, chooseEnglishVoice, createNarrator } = await import(audioModule.href);

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

class Clock {
  time = 0;
  next = 1;
  timers = new Map();
  set = (callback, delay) => {
    const id = this.next++;
    this.timers.set(id, { callback, due: this.time + delay });
    return id;
  };
  clear = id => { this.timers.delete(id); };
  tick(milliseconds) {
    const target = this.time + milliseconds;
    for (;;) {
      const entry = [...this.timers].filter(([, timer]) => timer.due <= target)
        .sort((a, b) => a[1].due - b[1].due)[0];
      if (!entry) break;
      const [id, timer] = entry;
      this.time = timer.due;
      this.timers.delete(id);
      timer.callback();
    }
    this.time = target;
  }
}

class Media {
  attributes = new Map();
  requests = [];
  pauseCalls = 0;
  loadCalls = 0;
  paused = true;
  error = null;
  onPlay = null;
  set src(value) { this.attributes.set('src', value); }
  get src() { return this.attributes.get('src') || ''; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  load() { this.loadCalls++; }
  pause() { this.pauseCalls++; this.paused = true; }
  play() {
    const request = { ...deferred(), src: this.src, playbackRate: this.playbackRate };
    this.requests.push(request);
    this.onPlay?.(request);
    this.paused = false;
    return request.promise;
  }
  fire(event) { this[`on${event}`]?.({ target: this }); }
}

class Utterance {
  constructor(text) { this.text = text; }
}

class Synth {
  voices = [];
  utterances = [];
  listeners = new Map();
  current = null;
  cancelCalls = 0;
  resumeCalls = 0;
  speaking = false;
  pending = false;
  paused = false;
  getVoices() { return this.voices; }
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  voicesChanged() {
    for (const listener of this.listeners.get('voiceschanged') || []) listener();
  }
  speak(utterance) {
    this.current = utterance;
    this.utterances.push(utterance);
    this.pending = true;
  }
  start() {
    this.pending = false;
    this.speaking = true;
    this.current?.onstart?.({});
  }
  finish() {
    this.pending = false;
    this.speaking = false;
    this.current?.onend?.({});
  }
  cancel() {
    this.cancelCalls++;
    const current = this.current;
    const error = this.speaking ? 'interrupted' : 'canceled';
    this.current = null;
    this.pending = false;
    this.speaking = false;
    current?.onerror?.({ error });
  }
  resume() { this.resumeCalls++; this.paused = false; }
}

const chinese = { name: '普通话', lang: 'zh-CN', localService: true };
const english = { name: 'English Natural', lang: 'en-US', localService: true };
const clips = { 猫: 'assets/voice/cat_001.mp3', 猫头鹰: 'assets/voice/owl_001.mp3' };

function harness({ synth = null, voices, manifest = { clips }, media = new Media(), narratorOptions = {} } = {}) {
  if (voices) { synth = new Synth(); synth.voices = voices; }
  const clock = new Clock();
  const states = [];
  const narrator = createNarrator({
    element: media, manifest, synth, Utterance: synth ? Utterance : null,
    setTimer: clock.set, clearTimer: clock.clear,
    onState: state => states.push({ ...state }),
    ...narratorOptions,
  });
  return { narrator, media, synth, clock, states,
    get latest() { return states.at(-1); },
  };
}

const flush = () => Promise.resolve();
const namedError = name => Object.assign(new Error(name), { name });

const flushTasks = () => new Promise(resolve => setImmediate(resolve));
function preloadHarness({ manifest = { clips }, ...narratorOptions } = {}) {
  const downloads = [];
  const liveURLs = new Map();
  const revoked = [];
  let nextURL = 0;
  const h = harness({ manifest, narratorOptions: {
    fetcher: (url, options) => {
      const request = { ...deferred(), url, options };
      downloads.push(request);
      return request.promise;
    },
    BlobConstructor: Blob,
    createObjectURL: blob => {
      const url = `blob:unit-test-${++nextURL}`;
      liveURLs.set(url, blob);
      return url;
    },
    revokeObjectURL: url => { revoked.push(url); liveURLs.delete(url); },
    ...narratorOptions,
  } });
  return { ...h, get latest() { return h.latest; }, downloads, liveURLs, revoked,
    respond(index, data = 'data', type = 'audio/mpeg') {
      const blob = new Blob([data], { type });
      downloads[index].resolve({ ok: true,
        headers: { get: name => name === 'content-length' ? String(blob.size) : name === 'content-type' ? type : null },
        blob: async () => blob,
      });
    },
  };
}

test('voice selection rejects English and missing language instead of guessing by name', () => {
  assert.equal(chooseChineseVoice([]), null);
  assert.equal(chooseChineseVoice([english, { name: 'Chinese Natural' }]), null);
  assert.equal(chooseChineseVoice([{ name: '中文', lang: 'en-US' }]), null);
});

test('voice selection prefers Mandarin, supports language separators, and leaves input intact', () => {
  const cantonese = { name: 'Natural', lang: 'zh-HK' };
  const mandarin = { name: 'Mandarin', lang: 'zh_CN' };
  const natural = { name: 'Natural Mandarin', lang: 'cmn-Hans-CN' };
  const voices = [english, cantonese, mandarin, natural];
  assert.equal(chooseChineseVoice(voices), natural);
  assert.deepEqual(voices, [english, cantonese, mandarin, natural]);
});

test('English selection prefers a natural local US voice and only falls back to other English voices', () => {
  const british = { name: 'Natural UK', lang: 'en-GB', localService: true };
  const plainUS = { name: 'US English', lang: 'en_US', localService: true };
  const remoteUS = { name: 'Natural US', lang: 'en-US', localService: false };
  const voices = [chinese, british, plainUS, remoteUS, english];
  assert.equal(chooseEnglishVoice(voices), english);
  assert.deepEqual(voices, [chinese, british, plainUS, remoteUS, english]);
  assert.equal(chooseEnglishVoice([chinese, british]), british);
  assert.equal(chooseEnglishVoice([chinese, { name: 'English Natural' }]), null);
  assert.equal(chooseEnglishVoice([]), null);
});

test('an English recording starts in the click stack without TTS, including after a recording failure', async () => {
  const englishClip = 'assets/voice/english_cat.mp3';
  const h = harness({ voices: [chinese, english], manifest: { clips: { cat: englishClip } } });
  let insideClick = true;
  h.media.onPlay = () => assert.equal(insideClick, true, 'English media.play must remain synchronous');
  h.narrator.speak('cat', { lang: 'en-US' });
  insideClick = false;
  assert.equal(h.media.requests[0].src, englishClip);
  assert.equal(h.media.requests[0].playbackRate, 1);
  assert.equal(h.synth.utterances.length, 0);
  h.media.requests[0].reject(namedError('NotSupportedError'));
  await flush();
  assert.equal(h.latest.state, 'error');
  assert.equal(h.latest.source, 'recording');
  assert.equal(h.synth.utterances.length, 0, 'a failed recording must never silently switch to device speech');
});

test('an English request without a clip uses an English voice while Chinese device info remains unchanged', () => {
  const h = harness({ voices: [chinese, english], manifest: { clips: {} } });
  h.narrator.speak('owl', { lang: 'en-US' });
  assert.equal(h.media.requests.length, 0);
  assert.equal(h.synth.current.text, 'owl');
  assert.equal(h.synth.current.voice, english);
  assert.equal(h.synth.current.lang, 'en-US');
  assert.equal(h.narrator.info().deviceVoice, chinese.name);
  assert.equal(h.narrator.info().englishDeviceVoice, english.name);
  h.synth.start();
  assert.equal(h.latest.state, 'playing');
});

test('missing English voices report unavailable instead of using Chinese or the platform default', () => {
  const h = harness({ voices: [chinese], manifest: { clips: {} } });
  h.narrator.speak('eagle', { lang: 'en-US' });
  assert.equal(h.latest.state, 'unavailable');
  assert.equal(h.latest.source, 'device');
  assert.match(h.latest.message, /英语/);
  assert.equal(h.synth.utterances.length, 0);
  assert.equal(h.media.requests.length, 0);
  assert.equal(h.narrator.info().englishDeviceVoice, null);
  assert.equal(h.narrator.info().deviceVoice, chinese.name);
});

test('retry retains the English text, language, device preference and speed after a voice error', () => {
  const h = harness({ voices: [chinese, english], manifest: { clips: { eagle: 'assets/voice/english_eagle.mp3' } } });
  h.narrator.speak('eagle', { lang: 'en-US', device: true, slow: true });
  h.synth.current.onerror({ error: 'voice-unavailable' });
  assert.equal(h.latest.state, 'unavailable');
  assert.match(h.latest.message, /英语/);
  const british = { name: 'UK English', lang: 'en-GB', localService: true };
  h.synth.voices = [chinese, british];
  h.narrator.retry();
  assert.equal(h.synth.current.text, 'eagle');
  assert.equal(h.synth.current.voice, british);
  assert.equal(h.synth.current.lang, 'en-GB');
  assert.equal(h.synth.current.rate, 0.9);
  assert.equal(h.media.requests.length, 0, 'retry must retain the explicit device mode');
  h.synth.start();
  assert.equal(h.latest.state, 'playing');
});

test('a recording starts synchronously in the click stack without any speech engine', () => {
  const h = harness();
  let insideClick = false;
  h.media.onPlay = () => assert.equal(insideClick, true, 'play must not be deferred');
  insideClick = true;
  h.narrator.speak('猫');
  insideClick = false;
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.media.requests[0].src, clips.猫);
  assert.equal(h.media.requests[0].playbackRate, 1);
  assert.equal(h.media.muted, false);
  assert.equal(h.media.volume, 1);
  assert.equal(h.latest.source, 'recording');
  assert.equal(h.latest.state, 'loading');
});

test('slow recording requests keep the original speed and playback events clear the startup timeout', () => {
  const h = harness();
  h.narrator.speak('猫', { slow: true });
  assert.equal(h.media.playbackRate, 1);
  assert.equal(h.media.requests[0].playbackRate, 1);
  h.media.fire('playing');
  assert.equal(h.latest.state, 'playing');
  h.clock.tick(20000);
  assert.equal(h.latest.state, 'playing');
  h.media.fire('ended');
  assert.equal(h.latest.state, 'idle');
});

test('NotAllowedError is blocked and retry immediately replays the same requested clip', async () => {
  const h = harness();
  h.narrator.speak('猫', { slow: true });
  h.media.requests[0].reject(namedError('NotAllowedError'));
  await flush();
  assert.equal(h.latest.state, 'blocked');
  assert.equal(h.latest.source, 'recording');
  assert.ok(h.latest.message.length > 0);
  let insideRetry = true;
  h.media.onPlay = () => assert.equal(insideRetry, true);
  h.narrator.retry();
  insideRetry = false;
  assert.equal(h.media.requests.length, 2);
  assert.equal(h.media.requests[1].src, clips.猫);
  assert.equal(h.media.requests[0].playbackRate, 1);
  assert.equal(h.media.requests[1].playbackRate, 1);
  h.media.fire('playing');
  assert.equal(h.latest.state, 'playing');
});

test('synchronous media exceptions use the same blocked flow', () => {
  const h = harness();
  h.media.onPlay = () => { throw namedError('NotAllowedError'); };
  assert.doesNotThrow(() => h.narrator.speak('猫'));
  assert.equal(h.latest.state, 'blocked');
});

test('a rejected old play promise cannot interrupt a newer playing request', async () => {
  const h = harness();
  h.narrator.speak('猫');
  const old = h.media.requests[0];
  h.narrator.speak('猫头鹰');
  h.media.fire('playing');
  const stateCount = h.states.length;
  const pauseCalls = h.media.pauseCalls;
  old.reject(namedError('NotAllowedError'));
  await flush();
  assert.equal(h.states.length, stateCount);
  assert.equal(h.media.pauseCalls, pauseCalls);
  assert.equal(h.media.src, clips.猫头鹰);
  assert.equal(h.latest.state, 'playing');
});

test('an old event callback cannot mark the next request as playing', () => {
  const h = harness();
  h.narrator.speak('猫');
  const oldPlaying = h.media.onplaying;
  h.narrator.speak('猫头鹰');
  oldPlaying();
  assert.equal(h.latest.state, 'loading');
  h.clock.tick(12000);
  assert.equal(h.latest.state, 'error', 'old callback must not clear the new timeout');
});

test('stop removes previous media and invalidates a pending rejection and retry', async () => {
  const h = harness();
  h.narrator.speak('猫');
  h.narrator.stop();
  const stateCount = h.states.length;
  h.media.requests[0].reject(namedError('NotAllowedError'));
  await flush();
  h.clock.tick(20000);
  h.narrator.retry();
  assert.equal(h.media.src, '');
  assert.equal(h.media.onplaying, null);
  assert.equal(h.media.onended, null);
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.states.length, stateCount);
  assert.equal(h.latest.state, 'idle');
});

test('a media startup timeout reports an error, pauses audio, and allows a user retry', () => {
  const h = harness();
  h.narrator.speak('猫');
  h.clock.tick(11999);
  assert.equal(h.latest.state, 'loading');
  h.clock.tick(1);
  assert.equal(h.latest.state, 'error');
  assert.equal(h.media.paused, true);
  assert.equal(h.media.onplaying, null);
  h.narrator.retry();
  assert.equal(h.media.requests.length, 2);
  assert.equal(h.latest.state, 'loading');
});

test('a media buffer stall has a timeout after playback has already started', () => {
  const h = harness();
  h.narrator.speak('猫');
  h.media.fire('playing');
  h.media.fire('waiting');
  assert.equal(h.latest.state, 'loading');
  h.clock.tick(12000);
  assert.equal(h.latest.state, 'error');
  assert.equal(h.media.paused, true);
});

test('native player pause clears a buffering timeout and resume restores playing state', () => {
  const h = harness();
  h.narrator.speak('猫');
  h.media.fire('playing');
  h.media.fire('waiting');
  h.media.paused = true;
  h.media.fire('pause');
  assert.equal(h.latest.state, 'idle');
  h.clock.tick(20000);
  assert.equal(h.latest.state, 'idle');
  h.media.paused = false;
  h.media.fire('playing');
  assert.equal(h.latest.state, 'playing');
});

test('unsupported or broken recordings do not silently start device speech', async () => {
  const h = harness({ voices: [chinese] });
  h.narrator.speak('猫');
  h.media.requests[0].reject(namedError('NotSupportedError'));
  await flush();
  assert.equal(h.latest.state, 'error');
  assert.equal(h.latest.source, 'recording');
  assert.equal(h.synth.utterances.length, 0);
});

test('device speech does not read Chinese through an English default voice', () => {
  const h = harness({ voices: [english], manifest: { clips: {} } });
  h.narrator.speak('猫');
  assert.equal(h.latest.state, 'unavailable');
  assert.equal(h.synth.utterances.length, 0);
  assert.equal(h.media.requests.length, 0);
});

test('voiceschanged followed by a click enables Chinese speech after an initially empty list', () => {
  const h = harness({ voices: [], manifest: { clips: {} } });
  h.narrator.speak('猫');
  assert.equal(h.latest.state, 'unavailable');
  h.synth.voices = [english, chinese];
  h.synth.voicesChanged();
  assert.equal(h.latest.capabilitiesChanged, true);
  assert.equal(h.narrator.info().deviceVoice, chinese.name);
  h.narrator.speak('猫');
  assert.equal(h.synth.utterances.length, 1);
  assert.equal(h.synth.utterances[0].voice, chinese);
  assert.equal(h.synth.utterances[0].lang, 'zh-CN');
  h.synth.start();
  assert.equal(h.latest.state, 'playing');
});

test('voice list is refreshed on click even if an older engine does not emit voiceschanged', () => {
  const h = harness({ voices: [], manifest: { clips: {} } });
  h.synth.addEventListener = undefined;
  h.synth.voices = [chinese];
  h.narrator.speak('猫');
  assert.equal(h.synth.utterances.length, 1);
});

test('speech that does not start within 5 seconds reports unavailable and is canceled', () => {
  const h = harness({ voices: [chinese], manifest: { clips: {} } });
  h.narrator.speak('猫');
  h.clock.tick(4999);
  assert.equal(h.latest.state, 'loading');
  h.clock.tick(1);
  assert.equal(h.latest.state, 'unavailable');
  assert.equal(h.synth.cancelCalls, 1);
  assert.equal(h.synth.utterances[0].onstart, null);
});

test('speech start clears its watchdog and normal end returns to idle', () => {
  const h = harness({ voices: [chinese], manifest: { clips: {} } });
  h.narrator.speak('猫头猫头鹰');
  h.synth.start();
  h.clock.tick(10000);
  assert.equal(h.latest.state, 'playing');
  h.synth.finish();
  assert.equal(h.latest.state, 'idle');
});

test('missing engine, language, and voice errors are reported as unavailable', () => {
  for (const error of ['synthesis-unavailable', 'language-unavailable', 'voice-unavailable']) {
    const h = harness({ voices: [chinese], manifest: { clips: {} } });
    h.narrator.speak('猫');
    h.synth.current.onerror({ error });
    assert.equal(h.latest.state, 'unavailable', error);
    assert.equal(h.synth.cancelCalls, 1, error);
    h.clock.tick(10000);
    assert.equal(h.latest.state, 'unavailable', error);
  }
});

test('rapid speech requests and stop cancel old utterances without stale-state changes', () => {
  const h = harness({ voices: [chinese], manifest: { clips: {} } });
  h.narrator.speak('猫');
  const oldStart = h.synth.current.onstart;
  const oldError = h.synth.current.onerror;
  h.narrator.speak('猫头鹰');
  assert.equal(h.synth.cancelCalls, 1);
  oldStart();
  oldError({ error: 'network' });
  assert.equal(h.latest.state, 'loading');
  h.synth.start();
  h.narrator.stop();
  const stateCount = h.states.length;
  oldError({ error: 'interrupted' });
  h.clock.tick(10000);
  assert.equal(h.synth.cancelCalls, 2);
  assert.equal(h.latest.state, 'idle');
  assert.equal(h.states.length, stateCount);
});

test('recordings are primary and device mode explicitly opts into local speech', () => {
  const h = harness({ voices: [chinese] });
  h.narrator.speak('猫');
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.synth.utterances.length, 0);
  h.narrator.speak('猫', { device: true, slow: true });
  assert.equal(h.synth.utterances.length, 1);
  assert.equal(h.synth.utterances[0].rate, 0.9);
  assert.equal(h.media.src, '');
  h.narrator.speak('猫', { device: true });
  assert.equal(h.synth.utterances.at(-1).rate, 0.97);
});

test('a current speech interruption finishes the active state instead of sticking on playing', () => {
  const h = harness({ voices: [chinese], manifest: { clips: {} } });
  h.narrator.speak('猫');
  h.synth.start();
  // Simulate the active engine being interrupted outside narrator.stop().
  h.synth.cancel();
  h.clock.tick(10000);
  assert.equal(h.latest.state, 'idle');
});

test('Chinese length substitutions preserve original manifest keys and never apply to English requests', () => {
  const text = '长尾巴，长长的翅膀，长名字，长的名字。小猫长大，长城。';
  const h = harness({ voices: [chinese, english], manifest: { clips: { [text]: clips.猫 } } });
  h.narrator.speak(text);
  assert.equal(h.media.requests[0].src, clips.猫);
  h.narrator.speak(text, { device: true });
  assert.equal(h.synth.current.text, '常尾巴，常常的翅膀，常名字，常的名字。小猫长大，长城。');
  h.narrator.retry();
  assert.equal(h.synth.current.text, '常尾巴，常常的翅膀，常名字，常的名字。小猫长大，长城。');
  h.narrator.speak(text, { lang: 'en-US', device: true });
  assert.equal(h.synth.current.text, text, 'English requests preserve the exact requested text');
  assert.equal(h.synth.current.voice, english);
});

test('a personalized greeting falls back synchronously when its device voice is absent', () => {
  for (const options of [{}, { voices: [] }, { voices: [english] }]) {
    const h = harness(options);
    let insideClick = true;
    h.media.onPlay = () => assert.equal(insideClick, true);
    h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' });
    insideClick = false;
    assert.equal(h.media.requests.length, 1);
    assert.equal(h.media.requests[0].src, clips.猫);
    assert.equal(h.latest.source, 'recording');
    assert.equal(h.latest.state, 'loading');
    assert.equal(h.synth?.utterances.length || 0, 0);
  }
});

test('a device greeting error falls back once, ignores late callbacks, and retries the recording', async () => {
  const h = harness({ voices: [chinese] });
  h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' });
  const old = h.synth.current;
  const callbacks = { start: old.onstart, end: old.onend, error: old.onerror };
  callbacks.error({ error: 'voice-unavailable' });
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.media.requests[0].src, clips.猫);
  assert.equal(h.synth.cancelCalls, 1);
  const states = h.states.length;
  callbacks.start(); callbacks.end(); callbacks.error({ error: 'network' });
  assert.equal(h.states.length, states);
  assert.equal(h.media.requests.length, 1);
  h.media.requests[0].reject(namedError('NotAllowedError'));
  await flush();
  assert.equal(h.latest.state, 'blocked');
  h.narrator.retry();
  assert.equal(h.media.requests[1].src, clips.猫);
  assert.equal(h.synth.utterances.length, 1, 'retry must not repeat the failed device greeting');
});

test('a greeting that does not start uses its recording after 1.5 seconds', () => {
  const h = harness({ voices: [chinese] });
  h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' });
  const lateStart = h.synth.current.onstart;
  h.clock.tick(1499);
  assert.equal(h.media.requests.length, 0);
  h.clock.tick(1);
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.media.requests[0].src, clips.猫);
  h.media.fire('playing');
  lateStart();
  h.clock.tick(15000);
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.latest.source, 'recording');
  assert.equal(h.latest.state, 'playing');
});

test('a started greeting has a bounded wait for completion, while a normal end cancels it', () => {
  const h = harness({ voices: [chinese] });
  h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' });
  h.synth.start();
  h.clock.tick(14999);
  assert.equal(h.media.requests.length, 0);
  h.clock.tick(1);
  assert.equal(h.media.requests[0].src, clips.猫);
  h.narrator.speak('小满，完成啦！', { device: true, fallbackText: '猫头鹰' });
  h.synth.start(); h.synth.finish();
  h.clock.tick(16000);
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.latest.state, 'idle');
});

test('stop, replacement and device interruption never resurrect an old greeting fallback', () => {
  for (const action of ['stop', 'replace', 'cancel']) {
    const h = harness({ voices: [chinese] });
    h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' });
    const oldError = h.synth.current.onerror;
    if (action === 'stop') h.narrator.stop();
    if (action === 'replace') { h.narrator.speak('猫头鹰'); h.media.fire('playing'); }
    if (action === 'cancel') h.synth.cancel();
    const states = h.states.length;
    oldError({ error: 'network' });
    h.clock.tick(20000);
    assert.equal(h.media.requests.length, action === 'replace' ? 1 : 0, action);
    assert.equal(h.states.length, states, action);
    assert.equal(h.latest.state, action === 'replace' ? 'playing' : 'idle', action);
  }
});

test('synchronous device exceptions use the configured recording', () => {
  for (const operation of ['construct', 'speak', 'resume']) {
    const synth = new Synth(); synth.voices = [chinese];
    const narratorOptions = {};
    const throwError = () => { throw new Error('Unavailable device engine'); };
    if (operation === 'construct') narratorOptions.Utterance = class { constructor() { throwError(); } };
    if (operation === 'speak') synth.speak = throwError;
    if (operation === 'resume') { synth.paused = true; synth.resume = throwError; }
    const h = harness({ synth, narratorOptions });
    assert.doesNotThrow(() => h.narrator.speak('小满，准备好了吗？', { device: true, fallbackText: '猫' }));
    assert.equal(h.media.requests.length, 1, operation);
    assert.equal(h.media.requests[0].src, clips.猫, operation);
  }
});

test('fallback requires an explicit device request and an allowlisted local recording', () => {
  const unsafe = { 外站: 'https://outside.invalid/voice.mp3', 上级: 'assets/voice/../voice.mp3', 参数: 'assets/voice/voice.mp3?x=1' };
  for (const options of [
    { fallbackText: '猫' },
    ...['', '不存在', ...Object.keys(unsafe)].map(fallbackText => ({ device: true, fallbackText })),
  ]) {
    const h = harness({ voices: [chinese], manifest: { clips: { ...clips, ...unsafe } } });
    h.narrator.speak('小满，准备好了吗？', options);
    h.clock.tick(1500);
    assert.equal(h.media.requests.length, 0);
    assert.equal(h.latest.state, 'loading');
    h.clock.tick(3500);
    assert.equal(h.latest.state, 'unavailable');
    assert.equal(h.media.requests.length, 0);
  }
});

test('prepare deduplicates safe manifest assets without playing or changing visible state', async () => {
  const h = preloadHarness({ manifest: { clips: {
    ...clips, 小猫: clips.猫,
    外站: 'https://example.com/cat.mp3', 跨域: '//example.com/assets/voice/cat.mp3',
    上级: 'assets/voice/../cat.mp3', 参数: 'assets/voice/cat.mp3?token=x',
  } } });
  const first = h.narrator.prepare(['猫', '猫', '小猫', '猫头鹰', '外站', '跨域', '上级', '参数']);
  const second = h.narrator.prepare(['猫', '猫头鹰']);
  assert.deepEqual(h.downloads.map(request => request.url), [clips.猫, clips.猫头鹰]);
  assert.ok(h.downloads.every(request => request.options.cache === 'force-cache'));
  assert.equal(h.media.requests.length, 0);
  assert.equal(h.states.length, 0);
  h.respond(0);
  h.respond(1);
  await Promise.all([first, second]);
  await h.narrator.prepare(['猫', '猫头鹰']);
  assert.equal(h.downloads.length, 2);
  assert.equal(h.liveURLs.size, 2);
  assert.equal(h.media.requests.length, 0);
  assert.equal(h.states.length, 0);
  assert.equal(h.clock.timers.size, 0);
});

test('a prepared recording starts from its Blob synchronously, including slow mode without TTS', async () => {
  const h = preloadHarness();
  const prepared = h.narrator.prepare(['猫']);
  h.respond(0);
  await prepared;
  let insideClick = false;
  h.media.onPlay = () => assert.equal(insideClick, true);
  insideClick = true;
  h.narrator.speak('猫', { slow: true });
  insideClick = false;
  assert.equal(h.media.requests.length, 1);
  assert.ok(h.liveURLs.has(h.media.requests[0].src));
  assert.equal(h.media.requests[0].playbackRate, 1);
  h.media.fire('playing');
  h.clock.tick(20000);
  assert.equal(h.latest.state, 'playing');
});

test('late preparation and old playback callbacks cannot replace the current question or restart stopped sound', async () => {
  const h = preloadHarness();
  const preparedCat = h.narrator.prepare(['猫']);
  h.narrator.speak('猫');
  assert.equal(h.media.requests[0].src, clips.猫, 'pending cache must not delay a tap');
  const oldPlaying = h.media.onplaying;
  h.narrator.speak('猫头鹰');
  const statesBefore = h.states.length;
  h.respond(0);
  await preparedCat;
  h.media.requests[0].reject(namedError('NotAllowedError'));
  oldPlaying();
  await flush();
  assert.equal(h.media.src, clips.猫头鹰);
  assert.equal(h.media.requests.length, 2);
  assert.equal(h.states.length, statesBefore);
  assert.equal(h.latest.state, 'loading');
  const preparedOwl = h.narrator.prepare(['猫头鹰']);
  h.narrator.stop();
  const stoppedStates = h.states.length;
  h.respond(1);
  await preparedOwl;
  assert.equal(h.media.src, '');
  assert.equal(h.media.requests.length, 2);
  assert.equal(h.states.length, stoppedStates);
  h.narrator.speak('猫');
  assert.ok(h.liveURLs.has(h.media.src));
});

test('network and explicit HTML preload failures stay silent, are not retried, and preserve direct playback', async () => {
  for (const failure of ['network', 'html']) {
    const h = preloadHarness();
    const prepared = h.narrator.prepare(['猫']);
    if (failure === 'network') h.downloads[0].reject(new Error('offline'));
    else h.respond(0, '<html>not audio</html>', 'text/html; charset=utf-8');
    await prepared;
    await h.narrator.prepare(['猫']);
    assert.equal(h.downloads.length, 1, failure);
    assert.equal(h.states.length, 0, failure);
    assert.equal(h.liveURLs.size, 0, failure);
    h.narrator.speak('猫');
    assert.equal(h.media.requests[0].src, clips.猫, failure);
  }
});

test('preloading bounds both simultaneous downloads and queued work', async () => {
  const texts = ['一', '二', '三', '四', '五', '六'];
  const manifest = { clips: Object.fromEntries(texts.map((text, index) => [text, `assets/voice/clip_${index}.mp3`])) };
  const h = preloadHarness({ manifest, cacheLimits: { maxClips: 2, maxBytes: 8 } });
  const prepared = h.narrator.prepare(texts);
  assert.equal(h.downloads.length, 2);
  h.respond(0);
  await flushTasks();
  assert.equal(h.downloads.length, 3, 'only one slot was released');
  h.respond(1);
  await flushTasks();
  assert.equal(h.downloads.length, 4);
  h.respond(2);
  h.respond(3);
  await prepared;
  assert.equal(h.downloads.length, 4, 'queue length is bounded by clip count plus concurrency');
  assert.equal(h.liveURLs.size, 2);
  const remaining = h.narrator.prepare(texts.slice(4));
  assert.equal(h.downloads.length, 6, 'skipped work can be requested by a later render');
  h.respond(4);
  h.respond(5);
  await remaining;
  assert.equal(h.liveURLs.size, 2);
});

test('LRU eviction stays within count/bytes and never revokes the selected playing Blob', async () => {
  const h = preloadHarness({
    manifest: { clips: { ...clips, 狐狸: 'assets/voice/fox_001.mp3', 熊: 'assets/voice/bear_001.mp3' } },
    cacheLimits: { maxClips: 2, maxBytes: 8 },
  });
  const initial = h.narrator.prepare(['猫', '猫头鹰']);
  h.respond(0);
  h.respond(1);
  await initial;
  const [catURL, owlURL] = h.liveURLs.keys();
  h.narrator.speak('猫');
  h.media.fire('playing');
  const fox = h.narrator.prepare(['狐狸']);
  h.respond(2);
  await fox;
  assert.deepEqual(h.revoked, [owlURL]);
  assert.equal(h.media.src, catURL);
  assert.equal(h.latest.state, 'playing');
  assert.equal(h.liveURLs.size, 2);
  assert.equal([...h.liveURLs.values()].reduce((total, blob) => total + blob.size, 0), 8);
  h.narrator.stop();
  const bear = h.narrator.prepare(['熊']);
  h.respond(3);
  await bear;
  assert.ok(h.revoked.includes(catURL), 'stopped source is now safe to evict');
  assert.equal(h.liveURLs.size, 2);
});

test('the byte limit evicts before the clip limit and rejects an oversized body', async () => {
  const h = preloadHarness({ cacheLimits: { maxClips: 4, maxBytes: 6 } });
  const prepared = h.narrator.prepare(['猫', '猫头鹰']);
  h.respond(0);
  h.respond(1);
  await prepared;
  assert.equal(h.liveURLs.size, 1, 'two 4-byte clips cannot fit in 6 bytes');
  assert.equal(h.revoked.length, 1);
  const oversized = preloadHarness({ cacheLimits: { maxBytes: 3 } });
  const rejected = oversized.narrator.prepare(['猫']);
  // No Content-Length: the actual decoded Blob size must also be checked.
  oversized.downloads[0].resolve({ ok: true, blob: async () => new Blob(['four']) });
  await rejected;
  await oversized.narrator.prepare(['猫']);
  assert.equal(oversized.liveURLs.size, 0);
  assert.equal(oversized.downloads.length, 1);
});

test('missing preload platform features preserve immediate URL playback', async () => {
  for (const feature of ['fetcher', 'BlobConstructor', 'createObjectURL', 'revokeObjectURL']) {
    const h = preloadHarness({ [feature]: null });
    await h.narrator.prepare(['猫']);
    assert.equal(h.downloads.length, 0, feature);
    h.narrator.speak('猫');
    assert.equal(h.media.requests[0].src, clips.猫, feature);
  }
});

test('a 9-second preload timeout releases download slots and ignores late data with or without abort support', async () => {
  for (const AbortControllerConstructor of [AbortController, null]) {
    const h = preloadHarness({ AbortControllerConstructor, cacheLimits: { concurrency: 1 } });
    const prepared = h.narrator.prepare(['猫', '猫头鹰']);
    assert.equal(h.downloads.length, 1);
    h.clock.tick(8999);
    assert.equal(h.downloads.length, 1);
    h.clock.tick(1);
    await flushTasks();
    assert.equal(h.downloads.length, 2, 'timeout must release the slot even if fetch never settles');
    if (AbortControllerConstructor) assert.equal(h.downloads[0].options.signal.aborted, true);
    else assert.equal(h.downloads[0].options.signal, undefined);
    h.respond(1);
    await prepared;
    h.respond(0);
    await flushTasks();
    assert.equal(h.liveURLs.size, 1, 'late response cannot join the cache');
    assert.equal(h.media.requests.length, 0);
    assert.equal(h.states.length, 0);
    await h.narrator.prepare(['猫']);
    assert.equal(h.downloads.length, 2, 'timed-out clips are not endlessly retried');
    h.narrator.speak('猫');
    assert.equal(h.media.src, clips.猫);
  }
});

test('bad cached audio is evicted and an explicit retry synchronously plays the original URL', async () => {
  const h = preloadHarness();
  const prepared = h.narrator.prepare(['猫']);
  h.respond(0, 'data', 'application/octet-stream');
  await prepared;
  h.narrator.speak('猫');
  const failedURL = h.media.src;
  h.media.error = { code: 3 };
  h.media.fire('error');
  assert.equal(h.latest.state, 'error');
  assert.equal(h.media.src, '');
  assert.deepEqual(h.revoked, [failedURL]);
  assert.equal(h.liveURLs.size, 0);
  await h.narrator.prepare(['猫']);
  assert.equal(h.downloads.length, 1);
  let insideClick = false;
  h.media.onPlay = () => assert.equal(insideClick, true);
  insideClick = true;
  h.narrator.retry();
  insideClick = false;
  assert.equal(h.media.requests.at(-1).src, clips.猫);
});

test('permission denial keeps a healthy cached Blob for the next explicit retry', async () => {
  const h = preloadHarness();
  const prepared = h.narrator.prepare(['猫']);
  h.respond(0);
  await prepared;
  h.narrator.speak('猫');
  const cachedURL = h.media.src;
  h.media.requests[0].reject(namedError('NotAllowedError'));
  await flush();
  assert.equal(h.latest.state, 'blocked');
  assert.equal(h.revoked.length, 0);
  h.narrator.retry();
  assert.equal(h.media.requests.at(-1).src, cachedURL);
});
