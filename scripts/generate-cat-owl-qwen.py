#!/usr/bin/env python3
"""Generate the exact game corpus with official Qwen3-TTS Chinese preset voices.

Local CPU inference using an existing official model snapshot only. No downloads,
service key, uploaded audio, or voice cloning.
Use --dry-run without model dependencies. Generation can resume matching clips;
the live manifest is replaced only when the complete unchanged corpus succeeds.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import ctypes
from datetime import datetime, timezone
import gc
import hashlib
from importlib import metadata
import json
import os
from pathlib import Path
import resource
import shutil
import signal
import subprocess
import sys
import tempfile
import time

MODEL_ID = "Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice"
MODEL_REVISION = "85e237c12c027371202489a0ec509ded67b5e4b5"
PACKAGES = {"qwen-tts": "0.1.1", "torch": "2.6.0", "torchaudio": "2.6.0",
            "transformers": "4.57.3", "accelerate": "1.12.0",
            "numpy": "2.2.6", "soundfile": "0.13.1", "onnxruntime": "1.32.0"}
# These are synthesis-only substitutions. UI text and manifest keys stay exact.
# Never replace every 长: future phrases such as 长大 require zhang instead.
PRONUNCIATION_MAP = {
    "长长的翅膀": "常常的翅膀",
    "很长的名字": "很常的名字",
    "长长的名字": "常常的名字",
    "长的名字": "常的名字",
    "长名字": "常名字",
    "长尾巴": "常尾巴",
}
LOUDNESS_FILTER = "loudnorm=I=-18:TP=-1.5:LRA=11"


def arguments():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    p.add_argument("--model-dir", type=Path, default=os.environ.get("CAT_OWL_QWEN_MODEL_DIR"),
                   help="Already downloaded official model snapshot; required except for --dry-run")
    p.add_argument("--speaker", choices=["Serena", "Vivian"], default="Serena")
    p.add_argument("--dtype", choices=["bfloat16", "float32"], default="bfloat16")
    p.add_argument("--threads", type=int, default=4)
    p.add_argument("--batch-size", type=int, choices=[1, 2, 3, 4], default=2)
    p.add_argument("--batch-timeout", type=int, default=600)
    p.add_argument("--seed", type=int, default=20261128)
    p.add_argument("--limit", type=int, default=0, help="Partial smoke test; never publishes an incomplete manifest")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--cache-version", default="1", help="Change this stable tag to rebuild assets; reuse it to resume")
    a = p.parse_args()
    if not 1 <= a.threads <= 16 or a.batch_timeout <= 0 or a.limit < 0:
        p.error("threads must be 1..16, timeout positive, and limit nonnegative")
    a.root = a.root.expanduser().resolve()
    if a.model_dir:
        a.model_dir = Path(a.model_dir).expanduser().resolve()
    if not a.dry_run and not a.model_dir:
        p.error("--model-dir is required: this generator never downloads models")
    return a


def site_directory(root):
    for candidate in [root, root/"dist", root/"public"/"play"/"cat-owl"]:
        if (candidate/"voice-lines.js").is_file():
            return candidate
    raise RuntimeError(f"Cannot locate voice-lines.js under {root}, dist/, or public/play/cat-owl/")


def corpus(site):
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is needed to read the game's voiceLines() export")
    source = """import {pathToFileURL} from 'node:url';
const {voiceLines}=await import(pathToFileURL(process.argv[1]).href);
process.stdout.write(JSON.stringify(voiceLines()));"""
    r = subprocess.run([node, "--input-type=module", "-e", source, str(site/"voice-lines.js")],
                       check=True, capture_output=True, text=True, timeout=30)
    lines = json.loads(r.stdout)
    if not isinstance(lines, list) or not lines or any(not isinstance(t, str) or not t.strip() for t in lines):
        raise RuntimeError("voiceLines() must return a nonempty array of nonempty strings")
    return list(dict.fromkeys(lines))


def synthesis_text(text):
    for original, replacement in sorted(PRONUNCIATION_MAP.items(), key=lambda p: -len(p[0])):
        text = text.replace(original, replacement)
    text = text.replace("＋", "，加上，")
    # Standalone animal labels need an explicit sentence boundary for stable EOS.
    # Punctuation affects synthesis only; it does not change the display or key.
    if text and text[-1] not in "。！？!?；;.…":
        text += "。"
    return text


def clip_name(text, args):
    signature = {"model": MODEL_ID, "revision": MODEL_REVISION, "voice": args.speaker,
                 "dtype": args.dtype, "seed": args.seed, "text": text,
                 "synthesisText": synthesis_text(text), "packages": PACKAGES,
                 "format": "mp3-24000-mono-64k-v1", "loudness": LOUDNESS_FILTER,
                 "cacheVersion": args.cache_version}
    data = json.dumps(signature, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(data).hexdigest()[:24]+".mp3"


@contextmanager
def deadline(seconds):
    old = signal.getsignal(signal.SIGALRM)
    def expired(_sig, _frame):
        raise TimeoutError(f"Operation exceeded {seconds} seconds")
    signal.signal(signal.SIGALRM, expired)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old)


def verify_mp3(path):
    if not path.is_file() or path.stat().st_size < 1000:
        raise ValueError(f"Missing or empty clip: {path}")
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                        "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", str(path)],
                       capture_output=True, text=True, check=True, timeout=15)
    data = json.loads(p.stdout)
    s = data.get("streams", [])
    d = float(data.get("format", {}).get("duration", 0))
    if len(s) != 1 or s[0].get("codec_name") != "mp3" or s[0].get("sample_rate") != "24000" or s[0].get("channels") != 1 or d <= .1:
        raise ValueError(f"Invalid MP3 metadata: {path}")
    return d


def load_model(args):
    os.environ.update({"OMP_NUM_THREADS": str(args.threads), "MKL_NUM_THREADS": str(args.threads),
                       "OPENBLAS_NUM_THREADS": str(args.threads), "TOKENIZERS_PARALLELISM": "false",
                       "ORT_DISABLE_TELEMETRY": "1", "GRADIO_ANALYTICS_ENABLED": "False",
                       "HF_HUB_DISABLE_TELEMETRY": "1", "HF_HUB_OFFLINE": "1"})
    for package, version in PACKAGES.items():
        actual = metadata.version(package)
        if actual.split("+")[0] != version:
            raise RuntimeError(f"Expected {package}=={version}; found {actual}")
    model_dir = args.model_dir
    if not model_dir:
        raise RuntimeError("An existing official --model-dir snapshot is required; no downloads are performed")
    if not (model_dir/"model.safetensors").is_file() or not (model_dir/"speech_tokenizer/model.safetensors").is_file():
        raise RuntimeError("The local model snapshot is incomplete")
    import onnxruntime
    onnxruntime.disable_telemetry_events()
    import torch
    from qwen_tts import Qwen3TTSModel
    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    with deadline(180):
        model = Qwen3TTSModel.from_pretrained(str(model_dir), device_map="cpu",
                                             dtype=getattr(torch, args.dtype),
                                             attn_implementation="sdpa", local_files_only=True)
    return model, torch


def save_wave(wave, sample_rate, destination):
    import numpy as np
    import soundfile as sf
    wave = np.asarray(wave, dtype=np.float32).reshape(-1)
    if not len(wave) or not np.isfinite(wave).all():
        raise ValueError("Empty or non-finite generated audio")
    if float(np.sqrt(np.mean(wave.astype(np.float64)**2))) < 0.0001:
        raise ValueError("Generated audio is effectively silent")
    with tempfile.TemporaryDirectory(prefix=".qwen-", dir=destination.parent) as temporary:
        wav = Path(temporary)/"sample.wav"
        mp3 = Path(temporary)/"sample.mp3"
        sf.write(wav, wave, sample_rate, subtype="PCM_16")
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                        "-map_metadata", "-1", "-af", LOUDNESS_FILTER, "-ar", "24000", "-ac", "1",
                        "-codec:a", "libmp3lame", "-b:a", "64k", str(mp3)], check=True, timeout=60)
        duration = verify_mp3(mp3)
        os.replace(mp3, destination)
    return duration


def release_batch_memory():
    """Return unused CPU allocator pages between batches on Linux."""
    gc.collect()
    if sys.platform.startswith("linux"):
        try:
            trim = ctypes.CDLL(None).malloc_trim
            trim.argtypes = [ctypes.c_size_t]
            trim.restype = ctypes.c_int
            trim(0)
        except (AttributeError, OSError):
            pass
    try:
        pages = int(Path("/proc/self/statm").read_text().split()[1])
        return round(pages*os.sysconf("SC_PAGE_SIZE")/1024**3, 3)
    except (OSError, ValueError, IndexError):
        return None


def write_manifest(site, names, args):
    manifest = {"version": 1, "provider": "qwen", "voiceId": args.speaker,
                "voiceName": "中文陪伴女声（"+args.speaker+"）",
                "model": MODEL_ID, "modelRevision": MODEL_REVISION,
                "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                "clips": {text: "assets/voice/"+name for text, name in names.items()}}
    body = "// Generated by scripts/generate-cat-owl-qwen.py.\nexport const VOICE_MANIFEST = "+json.dumps(manifest, ensure_ascii=False, indent=2)+";\n"
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", prefix=".voice-manifest-", suffix=".js", dir=site, delete=False) as f:
            temp = Path(f.name)
            f.write(body)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, site/"voice-manifest.js")
    finally:
        if temp and temp.exists():
            temp.unlink()


def main():
    args = arguments()
    site = site_directory(args.root)
    lines = corpus(site)
    names = {text: clip_name(text, args) for text in lines}
    chosen = lines[:args.limit] if args.limit else lines
    out = site/"assets"/"voice"
    print(json.dumps({"corpusLines": len(lines), "characters": sum(map(len, lines)),
                      "longestLine": max(map(len, lines)), "selectedLines": len(chosen),
                      "lengthPronunciationLines": sum(any(word in t for word in PRONUNCIATION_MAP) for t in lines),
                      "synthesisAdjustedLines": sum(t != synthesis_text(t) for t in lines),
                      "existingClips": sum((out/names[t]).is_file() for t in chosen),
                      "speaker": args.speaker, "dtype": args.dtype, "threads": args.threads,
                      "batchSize": args.batch_size, "siteDirectory": str(site), "dryRun": args.dry_run}, ensure_ascii=False, indent=2), flush=True)
    if args.dry_run:
        return 0
    if not all(shutil.which(x) for x in ["ffmpeg", "ffprobe"]):
        raise RuntimeError("ffmpeg and ffprobe are required")
    out.mkdir(parents=True, exist_ok=True)
    pending, cached, total_seconds = [], 0, 0.0
    for text in chosen:
        try:
            total_seconds += verify_mp3(out/names[text])
            cached += 1
        except (ValueError, OSError, subprocess.SubprocessError):
            pending.append(text)
    # Similar text lengths reduce padding work during official batched inference.
    pending.sort(key=lambda text: (len(synthesis_text(text)), text))
    model = torch = None
    started = time.monotonic()
    generated, inference_seconds = 0, 0.0
    for start in range(0, len(pending), args.batch_size):
        batch = pending[start:start+args.batch_size]
        if model is None:
            model, torch = load_model(args)
        spoken = [synthesis_text(t) for t in batch]
        seed_data = "\n".join(batch).encode()
        torch.manual_seed(args.seed + int(hashlib.sha256(seed_data).hexdigest()[:8], 16))
        token_limit = min(1536, max(128, max(map(len, spoken))*8+64))
        before = time.monotonic()
        print(json.dumps({"event": "batch-start", "number": start//args.batch_size+1,
                          "totalBatches": (len(pending)+args.batch_size-1)//args.batch_size,
                          "texts": batch}, ensure_ascii=False), flush=True)
        with deadline(args.batch_timeout), torch.inference_mode():
            # 0.6B has preset voices but no instruction or phoneme control.
            waves, sr = model.generate_custom_voice(text=spoken, language=["Chinese"]*len(batch),
                                                    speaker=[args.speaker]*len(batch), max_new_tokens=token_limit)
        elapsed = time.monotonic()-before
        inference_seconds += elapsed
        batch_audio = 0.0
        if len(waves) != len(batch):
            raise ValueError("The model returned the wrong batch size")
        for text, wave in zip(batch, waves):
            if len(wave)/sr >= (token_limit-2)/12.5:
                raise ValueError(f"Possible truncated generation: {text}")
            duration = save_wave(wave, sr, out/names[text])
            total_seconds += duration
            batch_audio += duration
            generated += 1
        del wave, waves
        rss_after_trim = release_batch_memory()
        print(json.dumps({"event": "batch-complete", "generatedClips": generated,
                          "inferenceSeconds": round(elapsed, 3), "audioSeconds": round(batch_audio, 3),
                          "rtf": round(elapsed/batch_audio, 3),
                          "peakRssGiB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024**2, 3),
                          "rssGiBAfterTrim": rss_after_trim}, ensure_ascii=False), flush=True)
    if corpus(site) != lines:
        raise RuntimeError("The corpus changed while generating; the existing manifest was preserved")
    complete = len(chosen) == len(lines)
    if complete:
        for text in lines:
            verify_mp3(out/names[text])
        write_manifest(site, names, args)
    print(json.dumps({"success": True, "manifestWritten": complete, "generatedClips": generated,
                      "cachedClips": cached, "audioSeconds": round(total_seconds, 3),
                      "inferenceSeconds": round(inference_seconds, 3),
                      "elapsedSeconds": round(time.monotonic()-started, 3),
                      "subjectivelyAuditioned": False}, ensure_ascii=False, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, TimeoutError, ValueError, OSError, subprocess.SubprocessError, metadata.PackageNotFoundError) as error:
        print(f"Generation failed: {error}\nThe live manifest was preserved; completed clips can be reused.", file=sys.stderr)
        raise SystemExit(1)
