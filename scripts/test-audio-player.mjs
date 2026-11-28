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
const { chooseChineseVoice, createNarrator } = await import(audioModule.href);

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

function harness({ synth = null, voices, manifest = { clips }, media = new Media() } = {}) {
  if (voices) { synth = new Synth(); synth.voices = voices; }
  const clock = new Clock();
  const states = [];
  const narrator = createNarrator({
    element: media, manifest, synth, Utterance: synth ? Utterance : null,
    setTimer: clock.set, clearTimer: clock.clear,
    onState: state => states.push({ ...state }),
  });
  return { narrator, media, synth, clock, states,
    get latest() { return states.at(-1); },
  };
}

const flush = () => Promise.resolve();
const namedError = name => Object.assign(new Error(name), { name });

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

test('a recording starts synchronously in the click stack without any speech engine', () => {
  const h = harness();
  let insideClick = false;
  h.media.onPlay = () => assert.equal(insideClick, true, 'play must not be deferred');
  insideClick = true;
  h.narrator.speak('猫');
  insideClick = false;
  assert.equal(h.media.requests.length, 1);
  assert.equal(h.media.requests[0].src, clips.猫);
  assert.equal(h.media.muted, false);
  assert.equal(h.media.volume, 1);
  assert.equal(h.latest.source, 'recording');
  assert.equal(h.latest.state, 'loading');
});

test('recording state reflects playback events and no start timeout fires after playing', () => {
  const h = harness();
  h.narrator.speak('猫', { slow: true });
  assert.ok(h.media.playbackRate < 1);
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
  assert.equal(h.media.requests[1].playbackRate, h.media.requests[0].playbackRate);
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
  assert.ok(h.synth.utterances[0].rate < 1);
  assert.equal(h.media.src, '');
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
