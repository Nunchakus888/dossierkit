// One persistent media element; no microphone or runtime synthesis service is used.
export function chooseChineseVoice(voices) {
  return voices.filter(voice => /^zh(?:[-_]|$)|^cmn(?:[-_]|$)/i.test(voice.lang || ''))
    .sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;
}

export function chooseEnglishVoice(voices) {
  return voices.filter(voice => /^en(?:[-_]|$)/i.test(voice.lang || ''))
    .sort((a, b) => englishVoiceScore(b) - englishVoiceScore(a))[0] || null;
}

function voiceScore(voice) {
  return (/^(zh[-_]CN|cmn[-_]Hans[-_]CN)$/i.test(voice.lang) ? 50 : 0)
    + (/natural|enhanced|premium|xiaoxiao|xiaoyi|ting.?ting|siri|自然|增强/i.test(voice.name) ? 20 : 0)
    + (voice.localService ? 5 : 0);
}

function englishVoiceScore(voice) {
  return (/^en[-_]US$/i.test(voice.lang) ? 50 : 0)
    + (/natural|enhanced|premium|siri/i.test(voice.name) ? 20 : 0)
    + (voice.localService ? 5 : 0);
}

function deviceSpeechText(text) {
  // These game phrases use cháng (length). Keep other uses, e.g. 长大, intact.
  return text.replace(/长长的翅膀|长尾巴|长的名字|长名字/g, phrase => phrase.replace(/长/g, '常'));
}

export function createNarrator({ element, manifest, onState = () => {},
  synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance,
  setTimer = setTimeout, clearTimer = clearTimeout,
  fetcher = globalThis.fetch?.bind(globalThis), BlobConstructor = globalThis.Blob,
  AbortControllerConstructor = globalThis.AbortController,
  createObjectURL = globalThis.URL?.createObjectURL?.bind(globalThis.URL),
  revokeObjectURL = globalThis.URL?.revokeObjectURL?.bind(globalThis.URL),
  cacheLimits = {},
}) {
  let sequence = 0;
  let timer;
  let utterance = null;
  let lastRequest = null;
  let voices = [];
  let activeBlobURL = null;
  let activeClipPath = null;
  let currentState = { state: 'idle', source: null, message: '' };
  const clips = manifest.clips || {};
  const boundedLimit = (value, maximum) => Number.isFinite(value) && value >= 1
    ? Math.min(maximum, Math.floor(value)) : maximum;
  const maxClips = boundedLimit(cacheLimits.maxClips, 24);
  const maxBytes = boundedLimit(cacheLimits.maxBytes, 8 * 1024 * 1024);
  const concurrency = boundedLimit(cacheLimits.concurrency, 2);
  const canPrepare = [fetcher, BlobConstructor, createObjectURL, revokeObjectURL]
    .every(dependency => typeof dependency === 'function');
  const cachedClips = new Map();
  const pendingClips = new Map();
  const failedClips = new Set();
  const preloadQueue = [];
  let cachedBytes = 0;
  let activePreloads = 0;

  function clipPath(text) {
    const clip = clips[String(text)];
    // Relative build assets only: no origin, traversal, query, or fragment.
    return typeof clip === 'string' && /^assets\/voice\/[a-zA-Z0-9_-]+\.mp3$/.test(clip)
      ? clip : null;
  }
  function touchCachedClip(clip) {
    const cached = cachedClips.get(clip);
    if (cached) { cachedClips.delete(clip); cachedClips.set(clip, cached); }
    return cached;
  }
  function discardCachedClip(clip) {
    const cached = cachedClips.get(clip);
    if (!cached) return;
    cachedClips.delete(clip);
    cachedBytes -= cached.size;
    try { revokeObjectURL(cached.url); } catch { /* Playback still has the original URL. */ }
  }
  function cacheBlob(clip, blob) {
    if (!(blob instanceof BlobConstructor) || blob.size === 0 || blob.size > maxBytes) {
      throw new Error('Audio preload exceeds the cache limits or has no audio data.');
    }
    while (cachedClips.size >= maxClips || cachedBytes + blob.size > maxBytes) {
      const evictable = [...cachedClips].find(([, cached]) => cached.url !== activeBlobURL);
      // Keep the selected source alive, including native pause/resume.
      if (!evictable) return;
      discardCachedClip(evictable[0]);
    }
    const url = createObjectURL(blob);
    cachedClips.set(clip, { url, size: blob.size });
    cachedBytes += blob.size;
  }
  async function preload(job) {
    let controller;
    try { controller = typeof AbortControllerConstructor === 'function' ? new AbortControllerConstructor() : null; }
    catch { /* A timeout still releases the queue without AbortController. */ }
    let expired = false;
    let timeout;
    try {
      const deadline = new Promise((_, reject) => {
        timeout = setTimer(() => {
          expired = true;
          try { controller?.abort(); } catch { /* The deadline also works without abort support. */ }
          reject(new Error('Audio preload timed out.'));
        }, 9000);
      });
      const download = (async () => {
        const options = { cache: 'force-cache' };
        if (controller) options.signal = controller.signal;
        const response = await fetcher(job.clip, options);
        if (expired || !response?.ok || Number(response.headers?.get?.('content-length')) > maxBytes
          || /^text\/html(?:\s*;|\s*$)/i.test(response.headers?.get?.('content-type') || '')) {
          throw new Error('Audio preload was not available within the cache limits.');
        }
        return response.blob();
      })();
      const blob = await Promise.race([download, deadline]);
      // A late fetch/body completion cannot populate a timed-out request.
      if (!expired) cacheBlob(job.clip, blob);
    } catch {
      // A failing asset gets one preload attempt per page session. A tap can
      // always play its original URL and offer the existing explicit retry.
      failedClips.add(job.clip);
    } finally {
      clearTimer(timeout);
      activePreloads -= 1;
      pendingClips.delete(job.clip);
      job.resolve();
      pumpPreloads();
    }
  }
  function pumpPreloads() {
    while (activePreloads < concurrency && preloadQueue.length) {
      activePreloads += 1;
      void preload(preloadQueue.shift());
    }
  }
  function prepare(texts) {
    if (!canPrepare) return Promise.resolve();
    const ready = [];
    for (const text of Array.isArray(texts) ? texts : [texts]) {
      const clip = clipPath(text);
      if (!clip || touchCachedClip(clip) || failedClips.has(clip)) continue;
      let job = pendingClips.get(clip);
      if (!job) {
        // Bound queued work as well as the completed Blob cache. A later
        // render can request skipped assets when queue slots are available.
        if (pendingClips.size >= maxClips + concurrency) continue;
        job = { clip };
        job.promise = new Promise(resolve => { job.resolve = resolve; });
        pendingClips.set(clip, job);
        preloadQueue.push(job);
      }
      ready.push(job.promise);
    }
    pumpPreloads();
    return Promise.all(ready).then(() => undefined);
  }
  const refreshVoices = () => {
    try { voices = synth?.getVoices() || []; } catch { voices = []; }
  };
  refreshVoices();
  synth?.addEventListener?.('voiceschanged', () => { refreshVoices(); onState({ ...currentState, capabilitiesChanged: true }); });

  function emit(state, source = null, message = '') {
    currentState = { state, source, message };
    onState(currentState);
  }
  function detachMediaEvents() {
    element.onplaying = element.onended = element.onerror = element.onwaiting = element.onpause = null;
  }
  function stop() {
    sequence += 1;
    clearTimer(timer);
    detachMediaEvents();
    element.pause();
    // Clearing src also prevents the native player from replaying a previous answer.
    if (element.getAttribute('src')) { element.removeAttribute('src'); element.load(); }
    activeBlobURL = null;
    activeClipPath = null;
    if (utterance || synth?.speaking || synth?.pending) { try { synth?.cancel(); } catch { /* Device engine unavailable. */ } }
    utterance = null;
    lastRequest = null;
    emit('idle');
  }
  function fail(token, state, source, message) {
    if (token !== sequence) return;
    clearTimer(timer);
    detachMediaEvents();
    element.pause();
    if (source === 'recording' && state === 'error' && activeBlobURL) {
      // Release a bad Blob only after stopping/clearing it. The next explicit
      // retry stays inside the tap and plays the original asset URL.
      const failedClip = activeClipPath;
      if (element.getAttribute('src')) { element.removeAttribute('src'); element.load(); }
      activeBlobURL = null;
      activeClipPath = null;
      failedClips.add(failedClip);
      discardCachedClip(failedClip);
    }
    if (utterance) { const previous = utterance; utterance = null; previous.onstart = previous.onend = previous.onerror = null; try { synth?.cancel(); } catch { /* Report below. */ } }
    emit(state, source, message);
  }
  function mediaFailure(token, error) {
    if (token !== sequence) return;
    if (error?.name === 'AbortError') return;
    if (error?.name === 'NotAllowedError') {
      fail(token, 'blocked', 'recording', '浏览器还没有允许声音，点“再试一次”播放。');
    } else if (error?.name === 'NotSupportedError' || element.error?.code === 3 || element.error?.code === 4) {
      fail(token, 'error', 'recording', '这段声音暂时没有加载好，点“再试一次”。');
    } else {
      fail(token, 'error', 'recording', '声音加载中断了，检查网络后再试一次。');
    }
  }
  function speak(text, { slow = false, device = false, lang = 'zh-CN', fallbackText = '' } = {}) {
    stop();
    const request = { text: String(text), slow, device, lang: String(lang || 'zh-CN').replace(/_/g, '-'), fallbackText: String(fallbackText || '') };
    lastRequest = request;
    const token = sequence;
    const clip = clipPath(request.text);
    // Only accept the same-origin, content-addressed paths produced by our build.
    if (!device && clip) {
      emit('loading', 'recording', '声音正在准备…');
      const cached = touchCachedClip(clip);
      activeBlobURL = cached?.url || null;
      activeClipPath = clip;
      element.src = cached?.url || clip;
      element.muted = false;
      element.volume = 1;
      // Recordings already contain their intended cadence and pauses.
      element.playbackRate = 1;
      element.preservesPitch = true;
      element.onplaying = () => { if (token === sequence) { clearTimer(timer); emit('playing', 'recording', '正在播放'); } };
      element.onwaiting = () => {
        if (token !== sequence) return;
        emit('loading', 'recording', '声音正在准备…');
        clearTimer(timer);
        timer = setTimer(() => fail(token, 'error', 'recording', '声音加载得有点慢，检查网络后再试一次。'), 12000);
      };
      element.onended = () => { if (token === sequence) { clearTimer(timer); emit('idle', 'recording'); } };
      element.onpause = () => { if (token === sequence) { clearTimer(timer); emit('idle', 'recording'); } };
      element.onerror = () => mediaFailure(token);
      timer = setTimer(() => fail(token, 'error', 'recording', '声音还没有播放出来，点“再试一次”。'), 12000);
      // Deliberately no await/fetch/timer before play(): preserve the original tap.
      try { const result = element.play(); result?.catch(error => mediaFailure(token, error)); }
      catch (error) { mediaFailure(token, error); }
      return;
    }

    // Only an explicitly requested device greeting may fall back to a known
    // recording. A failed recording never silently switches to device speech.
    const fallback = request.device && clipPath(request.fallbackText) ? request.fallbackText : null;
    let deviceSettled = false;
    function failDevice(state, message) {
      if (token !== sequence || deviceSettled) return;
      deviceSettled = true;
      if (fallback) {
        // speak() cancels the old utterance and invalidates its callbacks. With
        // no voice, this stays in the original tap; an async browser denial is
        // handled by the recording's normal retry control.
        speak(fallback, { slow: request.slow, lang: request.lang });
      } else fail(token, state, 'device', message);
    }
    refreshVoices();
    const isEnglish = /^en(?:-|$)/i.test(request.lang);
    const isChinese = /^(?:zh|cmn)(?:-|$)/i.test(request.lang);
    const languageName = isEnglish ? '英语' : isChinese ? '中文' : '所选语言';
    const voice = isEnglish ? chooseEnglishVoice(voices) : isChinese ? chooseChineseVoice(voices) : null;
    if (!synth || !Utterance || !voice) {
      failDevice('unavailable', `这台设备暂时没有可用的${languageName}朗读。可以在“声音设置”里查看。`);
      return;
    }
    emit('loading', 'device', '声音正在准备…');
    let spoken;
    try { spoken = new Utterance(isChinese ? deviceSpeechText(request.text) : request.text); }
    catch { failDevice('unavailable', `手机的${languageName}朗读暂时不可用，可以在“声音设置”里查看。`); return; }
    utterance = spoken;
    spoken.lang = voice.lang || request.lang;
    spoken.voice = voice;
    spoken.rate = slow ? 0.9 : 0.97;
    spoken.pitch = 1;
    spoken.volume = 1;
    spoken.onstart = () => {
      if (token !== sequence || deviceSettled) return;
      clearTimer(timer);
      // Personalized greetings are short. A broken device engine must not
      // leave them indefinitely busy after reporting that it has started.
      if (fallback) timer = setTimer(() => failDevice('unavailable', '手机朗读中断了。'), 15000);
      emit('playing', 'device', '正在朗读');
    };
    spoken.onend = () => { if (token === sequence && !deviceSettled) { deviceSettled = true; clearTimer(timer); utterance = null; emit('idle', 'device'); } };
    spoken.onerror = event => {
      if (token !== sequence || deviceSettled) return;
      if (['canceled', 'interrupted'].includes(event.error)) {
        deviceSettled = true; clearTimer(timer); utterance = null; emit('idle', 'device'); return;
      }
      const unavailable = ['language-unavailable', 'voice-unavailable', 'synthesis-unavailable'].includes(event.error);
      failDevice(unavailable ? 'unavailable' : 'error', unavailable
        ? `手机的${languageName}朗读暂时不可用，可以在“声音设置”里查看。`
        : event.error === 'not-allowed' ? '点“再试一次”，让浏览器播放声音。' : '这次没有读出声音，点“再试一次”。');
    };
    timer = setTimer(() => failDevice('unavailable', '手机没有启动朗读，可以在“声音设置”里查看。'), fallback ? 1500 : 5000);
    try { if (synth.paused) synth.resume(); synth.speak(spoken); }
    catch { failDevice('unavailable', `手机的${languageName}朗读暂时不可用，可以在“声音设置”里查看。`); }
  }
  function info() {
    refreshVoices();
    return { recordings: Object.keys(clips).length, provider: manifest.provider, voiceName: manifest.voiceName,
      deviceVoice: chooseChineseVoice(voices)?.name || null,
      englishDeviceVoice: chooseEnglishVoice(voices)?.name || null, status: currentState.state };
  }
  return { speak, stop, prepare, info, retry() { if (lastRequest) speak(lastRequest.text, lastRequest); } };
}
