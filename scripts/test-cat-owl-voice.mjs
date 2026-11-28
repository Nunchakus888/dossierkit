/** Offline tests only. No network, credentials or billable synthesis. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  clipFilename, generateVoices, parseTtsJsonlStream, runCli, synthesizeLine, validateMp3,
  DEFAULT_VOICE_ID, OUTPUT_FORMAT,
} from './generate-cat-owl-voice.mjs';

// Two silent MPEG-1 Layer III frames: 160 kbps, 44.1 kHz, no padding.
// This fixture tests framing and truncation, not the subjective quality of TTS.
function mp3Fixture() {
  const frame = Buffer.alloc(Math.floor(144000 * 160 / 44100));
  frame.set([0xff, 0xfb, 0xa0, 0x00]);
  return Buffer.concat([frame, frame]);
}
const MP3 = mp3Fixture();
const FINAL = { event: 'final', is_final: true, reason: 'TTS_STREAM_FINAL_REASON_CLOSED' };
const audioEvent = bytes => ({ event: 'audio', audio: bytes.toString('base64') });
const jsonl = (events, separator = '\n') => Buffer.from(events.map(event => JSON.stringify(event)).join(separator));
async function* splitBytes(bytes, size = bytes.length) {
  for (let offset = 0; offset < bytes.length; offset += size) yield bytes.subarray(offset, offset + size);
}
const hasCode = code => error => error?.code === code;

test('parses JSONL split at every byte, including UTF-8 and a final line without newline', async () => {
  const body = jsonl([{ event: 'ready', message: '准备好了' }, audioEvent(MP3), FINAL]);
  const audio = await parseTtsJsonlStream(splitBytes(body, 1));
  assert.deepEqual(audio, MP3);
  assert.deepEqual(validateMp3(audio), { frames: 2, sampleRate: 44100 });
});

test('concatenates multiple audio events across arbitrary MP3 boundaries and CRLF', async () => {
  const body = jsonl([{ event: 'ready' }, audioEvent(MP3.subarray(0, 13)), audioEvent(MP3.subarray(13, 700)), audioEvent(MP3.subarray(700)), FINAL], '\r\n');
  assert.deepEqual(await parseTtsJsonlStream(splitBytes(Buffer.concat([Buffer.from('\r\n'), body, Buffer.from('\r\n')]), 17)), MP3);
});

test('rejects an upstream error without echoing sensitive service messages', async () => {
  const body = jsonl([audioEvent(MP3), { event: 'error', error: { code: 'AUTH', message: 'secret-key-value' } }]);
  await assert.rejects(parseTtsJsonlStream(splitBytes(body)), error => error.code === 'SERVICE_ERROR' && !error.message.includes('secret-key-value'));
});

test('rejects EOF without the required final event', async () => {
  await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([audioEvent(MP3)]))), hasCode('MISSING_FINAL'));
});

test('rejects transport interruption even after valid audio chunks', async () => {
  async function* broken() {
    yield jsonl([audioEvent(MP3)]);
    throw new Error('private transport diagnostics');
  }
  await assert.rejects(parseTtsJsonlStream(broken()), error => error.code === 'STREAM_INTERRUPTED' && !error.message.includes('private'));
});

test('rejects empty audio, including an empty audio event followed by final', async () => {
  for (const events of [[FINAL], [audioEvent(Buffer.alloc(0)), FINAL]]) {
    await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl(events))), hasCode('EMPTY_AUDIO'));
  }
});

test('rejects abnormal final status and data after final', async () => {
  for (const final of [{ ...FINAL, is_final: false }, { ...FINAL, reason: 'CANCELLED' }]) {
    await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([audioEvent(MP3), final]))), hasCode('ABNORMAL_FINAL'));
  }
  await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([audioEvent(MP3), FINAL, audioEvent(MP3)]))), hasCode('EVENT_AFTER_FINAL'));
});

test('rejects malformed JSON, malformed base64, unsupported events and invalid UTF-8', async () => {
  await assert.rejects(parseTtsJsonlStream(splitBytes(Buffer.from('{oops}\n'))), hasCode('INVALID_JSONL'));
  await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([{ event: 'audio', audio: 'not!base64' }, FINAL]))), hasCode('INVALID_AUDIO'));
  await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([{ event: 'unexpected' }]))), hasCode('INVALID_EVENT'));
  await assert.rejects(parseTtsJsonlStream(splitBytes(Buffer.from([0xff, 0xfe, 0x0a]))), hasCode('STREAM_INTERRUPTED'));
});

test('enforces response, line and decoded-audio byte limits', async () => {
  const body = jsonl([audioEvent(MP3), FINAL]);
  await assert.rejects(parseTtsJsonlStream(splitBytes(body, 31), { maxResponseBytes: 30 }), hasCode('RESPONSE_TOO_LARGE'));
  await assert.rejects(parseTtsJsonlStream(splitBytes(body), { maxLineBytes: 30 }), hasCode('RESPONSE_TOO_LARGE'));
  await assert.rejects(parseTtsJsonlStream(splitBytes(body), { maxAudioBytes: MP3.length - 1 }), hasCode('AUDIO_TOO_LARGE'));
});

test('requires real complete MP3 framing; ID3 metadata or a sync prefix alone is insufficient', async () => {
  const invalid = [Buffer.from('ID3'), Buffer.from([0xff, 0xfb, 0xa0, 0x00]), MP3.subarray(0, MP3.length - 1), Buffer.alloc(MP3.length)];
  for (const bytes of invalid) {
    await assert.rejects(parseTtsJsonlStream(splitBytes(jsonl([audioEvent(bytes), FINAL]))), hasCode('INVALID_MP3'));
  }
  const id3 = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
  assert.equal(validateMp3(Buffer.concat([id3, MP3])).frames, 2);
});

test('authentication failures are not retried and never read response bodies', async () => {
  for (const status of [401, 403]) {
    let calls = 0;
    await assert.rejects(synthesizeLine('猫', {
      apiKey: 'test-only-secret',
      fetchImpl: async () => { calls += 1; return { status, ok: false, get body() { throw new Error('must not read'); } }; },
    }), hasCode('AUTH_FAILED'));
    assert.equal(calls, 1);
  }
});

test('uses the documented request format and produces the requested mobile-friendly MP3', async () => {
  let request;
  const audio = await synthesizeLine('猫。', {
    apiKey: 'test-only-secret',
    fetchImpl: async (url, init) => {
      request = { url, init };
      return { status: 200, ok: true, body: splitBytes(jsonl([audioEvent(MP3), FINAL]), 9) };
    },
  });
  assert.deepEqual(audio, MP3);
  assert.equal(request.url, `https://voice.cn-beijing.volces.com/api/v3/text-to-speech/${DEFAULT_VOICE_ID}/streaming`);
  assert.equal(request.init.headers['X-Api-Key'], 'test-only-secret');
  assert.match(request.init.headers['X-Request-Id'], /^[0-9a-f-]{36}$/);
  const payload = JSON.parse(request.init.body);
  assert.equal(payload.text, '猫。');
  assert.equal(payload.model_id, 'doubao-seed-tts-3.0');
  assert.deepEqual(payload.output_format, OUTPUT_FORMAT);
  assert.equal(payload.voice_settings.speed, 0.98);
});

test('timeout also covers a response body that stalls during streaming', async () => {
  // Keep the event loop alive while the production timer is intentionally unref'd.
  const keeper = setInterval(() => {}, 1000);
  try {
    await assert.rejects(synthesizeLine('猫', {
      apiKey: 'test-only-secret', timeoutMs: 10,
      fetchImpl: async (_url, { signal }) => ({
        status: 200, ok: true,
        body: (async function* () {
          await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
          yield Buffer.alloc(0);
        })(),
      }),
    }), hasCode('TIMEOUT'));
  } finally { clearInterval(keeper); }
});

test('hashes preserve exact spoken text and change when the voice changes', () => {
  assert.equal(clipFilename('猫'), clipFilename('猫'));
  assert.notEqual(clipFilename('猫'), clipFilename('猫。'));
  assert.notEqual(clipFilename('猫'), clipFilename(' 猫'));
  assert.notEqual(clipFilename('猫'), clipFilename('猫', 'another-voice'));
  assert.match(clipFilename('猫'), /^[a-f0-9]{64}\.mp3$/);
});

async function withGame(callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cat-owl-voice-test-'));
  try {
    await writeFile(path.join(root, 'package.json'), '{"type":"module"}');
    await writeFile(path.join(root, 'voice-lines.js'), "export const voiceLines = () => ['猫', '鹰'];\n");
    await writeFile(path.join(root, 'voice-manifest.js'), 'export const VOICE_MANIFEST = { version: 1, clips: {} };\n');
    return await callback(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}

test('default dry-run performs no requests or file writes, even without a key', async () => withGame(async root => {
  const before = await readdir(root);
  let calls = 0;
  const result = await runCli(['--root', root], { env: {}, fetchImpl: () => { calls += 1; throw new Error('must not call'); }, log: () => {} });
  assert.equal(result.dryRun, true);
  assert.equal(result.total, 2);
  assert.equal(calls, 0);
  assert.deepEqual(await readdir(root), before);
}));

test('--write without a key fails safely before creating audio files', async () => withGame(async root => {
  const before = await readdir(root);
  await assert.rejects(runCli(['--root', root, '--write'], { env: {}, fetchImpl: () => { throw new Error('must not call'); }, log: () => {} }), hasCode('MISSING_KEY'));
  assert.deepEqual(await readdir(root), before);
}));

test('a later failed clip leaves the old manifest unchanged and releases the generation lock', async () => withGame(async root => {
  const before = await readFile(path.join(root, 'voice-manifest.js'), 'utf8');
  let calls = 0;
  await assert.rejects(generateVoices({
    root, write: true, env: { DOUBAO_TTS_API_KEY: 'test-only-secret' }, log: () => {},
    fetchImpl: async () => ({ status: 200, ok: true, body: splitBytes(jsonl(++calls === 1 ? [audioEvent(MP3), FINAL] : [audioEvent(MP3)])) }),
  }), hasCode('MISSING_FINAL'));
  assert.equal(await readFile(path.join(root, 'voice-manifest.js'), 'utf8'), before);
  const files = await readdir(path.join(root, 'assets', 'voice'));
  assert.equal(files.length, 1);
  assert.match(files[0], /^[a-f0-9]{64}\.mp3$/);
}));

test('successful generation writes an exact-text manifest, then reuses valid cached clips without requests', async () => withGame(async root => {
  let calls = 0;
  const options = {
    root, write: true, env: { DOUBAO_TTS_API_KEY: 'test-only-secret' }, log: () => {},
    fetchImpl: async () => { calls += 1; return { status: 200, ok: true, body: splitBytes(jsonl([audioEvent(MP3), FINAL])) }; },
  };
  const first = await generateVoices(options);
  assert.equal(calls, 2);
  assert.deepEqual(Object.keys(first.manifest.clips), ['猫', '鹰']);
  assert.equal(first.manifest.clips['猫'], `assets/voice/${clipFilename('猫')}`);
  const saved = await readFile(path.join(root, 'voice-manifest.js'), 'utf8');
  assert.ok(saved.includes('export const VOICE_MANIFEST = Object.freeze('));
  assert.ok(!saved.includes('test-only-secret'));
  const second = await generateVoices(options);
  assert.equal(second.generated, 0);
  assert.equal(second.cached, 2);
  assert.equal(calls, 2);
}));
