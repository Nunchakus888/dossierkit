#!/usr/bin/env node
/**
 * Pre-generate the game's exact spoken lines with Doubao Seed TTS 3.0.
 *
 * Preview (default; no key or network required):
 *   node scripts/generate-cat-owl-voice.mjs --root dist --dry-run
 * Generate only after setting DOUBAO_TTS_API_KEY in the environment:
 *   node scripts/generate-cat-owl-voice.mjs --root public/play/cat-owl --write
 *
 * Optional environment overrides: DOUBAO_TTS_VOICE_ID, DOUBAO_TTS_VOICE_NAME.
 * No credential is written to disk, included in filenames, or logged.
 * API reference, checked 2026-11-28:
 * https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming?lang=zh
 */

import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_VOICE_ID = 'multi_female_xiaoxue_v3_uranus_bigtts';
export const DEFAULT_VOICE_NAME = '儿童绘本 3.0';
export const MODEL_ID = 'doubao-seed-tts-3.0';
export const OUTPUT_FORMAT = Object.freeze({ format: 'mp3', sample_rate: 44100, bit_rate: 160000 });
export const VOICE_SETTINGS = Object.freeze({
  speed: 0.98,
  pitch: 0,
  instructions: Object.freeze(['像温柔有耐心的绘本老师，普通话自然清晰，轻松亲切，不逐字拖长。']),
});
const NORMAL_FINAL_REASON = 'TTS_STREAM_FINAL_REASON_CLOSED';
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MAX_LINE_BYTES = 6 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 45_000;

export class VoiceGenerationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VoiceGenerationError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new VoiceGenerationError(code, message);
}

/** Structural validation: complete MPEG Layer III frames, not just an ID3 tag. */
export function validateMp3(value) {
  const audio = Buffer.from(value);
  let offset = 0;
  let frames = 0;
  let firstSampleRate;
  if (audio.length >= 3 && audio.toString('ascii', 0, 3) === 'ID3') {
    if (audio.length < 10 || audio[3] < 2 || audio[3] > 4 || audio.subarray(6, 10).some(byte => byte > 127)) {
      fail('INVALID_MP3', 'Audio contains an invalid ID3 header.');
    }
    const tagSize = audio[6] * 0x200000 + audio[7] * 0x4000 + audio[8] * 0x80 + audio[9];
    offset = 10 + tagSize + (audio[3] === 4 && (audio[5] & 0x10) ? 10 : 0);
    if (offset >= audio.length) fail('INVALID_MP3', 'Audio has metadata but no complete MP3 frames.');
  }
  while (offset < audio.length) {
    // A conventional ID3v1 footer is allowed after the actual audio frames.
    if (audio.length - offset === 128 && audio.toString('ascii', offset, offset + 3) === 'TAG') break;
    if (audio.length - offset < 4) fail('INVALID_MP3', 'Audio ends with an incomplete MP3 frame.');
    const header = audio.readUInt32BE(offset);
    const version = (header >>> 19) & 3;
    const layer = (header >>> 17) & 3;
    const rateIndex = (header >>> 12) & 15;
    const sampleIndex = (header >>> 10) & 3;
    if ((header >>> 21) !== 0x7ff || version === 1 || layer !== 1 || rateIndex === 0 || rateIndex === 15 || sampleIndex === 3) {
      fail('INVALID_MP3', 'Audio does not contain a valid sequence of MP3 frames.');
    }
    const rates = version === 3
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const sampleRate = [44100, 48000, 32000][sampleIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const frameSize = Math.floor((version === 3 ? 144000 : 72000) * rates[rateIndex] / sampleRate) + ((header >>> 9) & 1);
    if (frameSize < 4 || offset + frameSize > audio.length) fail('INVALID_MP3', 'Audio contains a truncated MP3 frame.');
    if (firstSampleRate !== undefined && firstSampleRate !== sampleRate) fail('INVALID_MP3', 'MP3 sample rate changes inside one clip.');
    firstSampleRate ??= sampleRate;
    offset += frameSize;
    frames += 1;
  }
  if (frames < 2) fail('INVALID_MP3', 'Audio must contain at least two complete MP3 frames.');
  return { frames, sampleRate: firstSampleRate };
}

function decodeAudio(encoded) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
    fail('INVALID_AUDIO', 'The audio event does not contain valid base64.');
  }
  const decoded = Buffer.from(encoded, 'base64');
  if (decoded.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    fail('INVALID_AUDIO', 'The audio event contains malformed base64.');
  }
  return decoded;
}

/**
 * Parse JSONL over arbitrary UTF-8 byte boundaries, including CRLF and an
 * unterminated final line. An ordinary EOF never substitutes for a final event.
 * @param {AsyncIterable<Uint8Array|string>} source
 */
export async function parseTtsJsonlStream(source, {
  maxResponseBytes = MAX_RESPONSE_BYTES,
  maxAudioBytes = MAX_AUDIO_BYTES,
  maxLineBytes = MAX_LINE_BYTES,
} = {}) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks = [];
  let pending = '';
  let receivedBytes = 0;
  let audioBytes = 0;
  let finalSeen = false;

  function consumeLine(rawLine) {
    const line = rawLine.trim();
    if (!line) return;
    if (Buffer.byteLength(line) > maxLineBytes) fail('RESPONSE_TOO_LARGE', 'One TTS event exceeds the allowed size.');
    let event;
    try { event = JSON.parse(line); } catch { fail('INVALID_JSONL', 'The TTS stream contains invalid JSON.'); }
    if (!event || typeof event !== 'object' || Array.isArray(event)) fail('INVALID_EVENT', 'The TTS stream contains an invalid event.');
    if (finalSeen) fail('EVENT_AFTER_FINAL', 'The TTS stream contains data after its final event.');
    switch (event.event) {
      case 'ready':
        break;
      case 'audio': {
        const audio = decodeAudio(event.audio);
        audioBytes += audio.length;
        if (audioBytes > maxAudioBytes) fail('AUDIO_TOO_LARGE', 'Generated audio exceeds the allowed size.');
        if (audio.length) chunks.push(audio);
        break;
      }
      case 'final':
        if (event.is_final !== true || event.reason !== NORMAL_FINAL_REASON) {
          fail('ABNORMAL_FINAL', 'The TTS stream did not finish normally.');
        }
        finalSeen = true;
        break;
      case 'error':
        // Upstream messages can contain sensitive request data; do not echo them.
        fail('SERVICE_ERROR', 'The TTS service returned an error event; no audio was accepted.');
        break;
      default:
        fail('INVALID_EVENT', 'The TTS stream contains an unsupported event.');
    }
  }

  try {
    for await (const chunk of source) {
      const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      if (!(bytes instanceof Uint8Array)) fail('INVALID_CHUNK', 'The TTS stream contains an invalid byte chunk.');
      receivedBytes += bytes.byteLength;
      if (receivedBytes > maxResponseBytes) fail('RESPONSE_TOO_LARGE', 'The TTS response exceeds the allowed size.');
      pending += decoder.decode(bytes, { stream: true });
      let newline;
      while ((newline = pending.indexOf('\n')) !== -1) {
        consumeLine(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
      }
      if (Buffer.byteLength(pending) > maxLineBytes) fail('RESPONSE_TOO_LARGE', 'One TTS event exceeds the allowed size.');
    }
    pending += decoder.decode();
    consumeLine(pending);
  } catch (error) {
    if (error instanceof VoiceGenerationError) throw error;
    fail('STREAM_INTERRUPTED', 'The TTS response was interrupted or contained invalid UTF-8.');
  }
  if (!finalSeen) fail('MISSING_FINAL', 'The TTS stream ended before its normal final event.');
  if (!audioBytes) fail('EMPTY_AUDIO', 'The TTS stream finished without audio.');
  const audio = Buffer.concat(chunks, audioBytes);
  validateMp3(audio);
  return audio;
}

export function synthesisBody(text) {
  return { text, model_id: MODEL_ID, language_code: 'zh-CN', output_format: OUTPUT_FORMAT, voice_settings: VOICE_SETTINGS };
}

export function clipFilename(text, voiceId = DEFAULT_VOICE_ID) {
  const hash = createHash('sha256').update(JSON.stringify({ schema: 1, voiceId, request: synthesisBody(text) })).digest('hex');
  return `${hash}.mp3`;
}

/** No automatic retries: in particular, an authentication failure is final. */
export async function synthesizeLine(text, {
  apiKey,
  voiceId = DEFAULT_VOICE_ID,
  fetchImpl = globalThis.fetch,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  if (!apiKey || !apiKey.trim()) fail('MISSING_KEY', 'Set DOUBAO_TTS_API_KEY before using --write. No request was made.');
  if (typeof fetchImpl !== 'function') fail('NO_FETCH', 'Use Node.js 18 or newer, with built-in fetch.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const response = await fetchImpl(`https://voice.cn-beijing.volces.com/api/v3/text-to-speech/${encodeURIComponent(voiceId)}/streaming`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json', 'X-Request-Id': randomUUID() },
      body: JSON.stringify(synthesisBody(text)),
    });
    if (response.status === 401 || response.status === 403) {
      fail('AUTH_FAILED', `TTS authentication was rejected (HTTP ${response.status}). Check the key and its permissions; no retry was made.`);
    }
    if (!response.ok) fail('HTTP_ERROR', `The TTS request failed (HTTP ${response.status}). No response body or headers were logged.`);
    if (!response.body) fail('EMPTY_RESPONSE', 'The TTS service returned no response stream.');
    return await parseTtsJsonlStream(response.body);
  } catch (error) {
    if (controller.signal.aborted) fail('TIMEOUT', 'The TTS request or response stream exceeded its time limit.');
    if (error instanceof VoiceGenerationError) throw error;
    fail('NETWORK_ERROR', 'The TTS request could not complete. Check network access; no retry was made.');
  } finally {
    clearTimeout(timer);
  }
}

async function atomicWrite(destination, contents) {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, { flag: 'wx', mode: 0o644 });
    await rename(temporary, destination);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

export async function loadVoiceLines(root) {
  let corpus;
  try {
    corpus = await import(pathToFileURL(path.join(root, 'voice-lines.js')).href);
  } catch {
    fail('CORPUS_UNAVAILABLE', 'Could not import voice-lines.js. Set --root to the game directory and use an ESM-capable Node.js project.');
  }
  if (typeof corpus.voiceLines !== 'function') fail('INVALID_CORPUS', 'voice-lines.js must export voiceLines().');
  const lines = corpus.voiceLines();
  if (!Array.isArray(lines) || !lines.length || lines.some(line => typeof line !== 'string' || !line.trim())) {
    fail('INVALID_CORPUS', 'voiceLines() must return a non-empty array of non-empty spoken strings.');
  }
  // Preserve exact whitespace and punctuation, because clips are keyed by UI text.
  return [...new Set(lines)];
}

/** Generate clips sequentially; replace the manifest only after every clip passes. */
export async function generateVoices({ root, write = false, env = process.env, fetchImpl = globalThis.fetch, log = console.log }) {
  root = path.resolve(root);
  const lines = await loadVoiceLines(root);
  const voiceId = env.DOUBAO_TTS_VOICE_ID || DEFAULT_VOICE_ID;
  const voiceName = env.DOUBAO_TTS_VOICE_NAME || (voiceId === DEFAULT_VOICE_ID ? DEFAULT_VOICE_NAME : voiceId);
  const apiKey = env.DOUBAO_TTS_API_KEY;
  if (write && (!apiKey || !apiKey.trim())) fail('MISSING_KEY', 'Set DOUBAO_TTS_API_KEY before using --write. No request or file write was made.');
  const plan = lines.map(text => ({ text, relative: `assets/voice/${clipFilename(text, voiceId)}` }));
  const manifestPath = path.join(root, 'voice-manifest.js');
  const cached = new Set();
  for (const item of plan) {
    try {
      validateMp3(await readFile(path.join(root, item.relative)));
      cached.add(item.relative);
    } catch { /* Missing or corrupt cached audio is regenerated. */ }
  }
  log(`${write ? 'Generate' : 'Dry run'}: ${lines.length} unique lines; ${cached.size} valid cached clips; ${lines.length - cached.size} requests needed.`);
  log(`Voice: ${voiceName}; output: MP3 / ${OUTPUT_FORMAT.sample_rate} Hz / ${OUTPUT_FORMAT.bit_rate} bps.`);
  if (!write) {
    log('No requests or file writes were made. Use --write to generate audio.');
    return { dryRun: true, total: lines.length, cached: cached.size, generated: 0 };
  }
  const voiceDirectory = path.join(root, 'assets', 'voice');
  await mkdir(voiceDirectory, { recursive: true });
  const lockPath = path.join(voiceDirectory, '.generation.lock');
  let lock;
  try { lock = await open(lockPath, 'wx', 0o600); } catch (error) {
    if (error.code === 'EEXIST') fail('GENERATION_LOCKED', 'A voice-generation lock already exists. Check for another running generator before removing a stale lock.');
    throw error;
  }
  let generated = 0;
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    const clips = Object.create(null);
    for (let index = 0; index < plan.length; index += 1) {
      const item = plan[index];
      if (!cached.has(item.relative)) {
        const audio = await synthesizeLine(item.text, { apiKey, voiceId, fetchImpl });
        await atomicWrite(path.join(root, item.relative), audio);
        generated += 1;
        log(`Generated ${index + 1}/${plan.length}.`);
      }
      clips[item.text] = item.relative;
    }
    const manifest = { version: 1, provider: 'doubao-seed-tts-3.0', voiceId, voiceName, generatedAt: new Date().toISOString(), clips };
    await atomicWrite(manifestPath, `// Generated by scripts/generate-cat-owl-voice.mjs. Do not edit clip keys by hand.\nexport const VOICE_MANIFEST = Object.freeze(${JSON.stringify(manifest, null, 2)});\n`);
    log(`Complete: ${generated} new clips; ${cached.size} reused. The manifest now contains all ${lines.length} lines.`);
    return { dryRun: false, total: lines.length, cached: cached.size, generated, manifest };
  } finally {
    await lock.close();
    await unlink(lockPath).catch(() => {});
  }
}

async function defaultRoot() {
  const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const candidate of ['public/play/cat-owl', 'dist']) {
    const root = path.join(repository, candidate);
    try { await access(path.join(root, 'voice-lines.js')); return root; } catch { /* Try next layout. */ }
  }
  return path.join(repository, 'dist');
}

export async function runCli(argv = process.argv.slice(2), { env = process.env, fetchImpl = globalThis.fetch, log = console.log } = {}) {
  let root;
  let mode;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      log('Usage: node scripts/generate-cat-owl-voice.mjs [--root GAME_DIRECTORY] [--dry-run | --write]\nDefault: dry run; no requests or file writes. --write requires DOUBAO_TTS_API_KEY.');
      return { help: true };
    }
    if (arg === '--root') {
      if (!argv[index + 1] || argv[index + 1].startsWith('--')) fail('BAD_ARGUMENT', '--root requires a directory.');
      root = argv[++index];
    } else if (arg.startsWith('--root=')) {
      root = arg.slice(7);
      if (!root) fail('BAD_ARGUMENT', '--root requires a directory.');
    } else if (arg === '--write' || arg === '--dry-run') {
      if (mode && mode !== arg) fail('BAD_ARGUMENT', 'Choose --dry-run or --write, not both.');
      mode = arg;
    } else {
      fail('BAD_ARGUMENT', 'Unrecognized argument. Use --help for supported options.');
    }
  }
  return generateVoices({ root: root || await defaultRoot(), write: mode === '--write', env, fetchImpl, log });
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  runCli().catch(error => {
    // Never print fetch error objects, stacks, request headers, or upstream bodies.
    const message = error instanceof VoiceGenerationError ? error.message : 'Generation failed while reading or writing local files.';
    const key = process.env.DOUBAO_TTS_API_KEY;
    console.error(`Voice generation failed: ${key ? message.split(key).join('[REDACTED]') : message}`);
    process.exitCode = 1;
  });
}
