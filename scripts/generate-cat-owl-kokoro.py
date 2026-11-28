#!/usr/bin/env python3
"""Generate the game's exact speech corpus as ordinary, browser-playable MP3s.

No service account, API key, hosted inference endpoint, or browser voice is used.
The model and voice are downloaded from their public, official Hugging Face repo.
Only a completely generated and verified corpus replaces voice-manifest.js.
"""

from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
from importlib import metadata
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time


REPO_ID = "hexgrad/Kokoro-82M-v1.1-zh"
MODEL_REVISION = "01e7505bd6a7a2ac4975463114c3a7650a9f7218"
MODEL_FILENAME = "kokoro-v1_1-zh.pth"
MODEL_SHA256 = "b1d8410fa44dfb5c15471fd6c4225ea6b4e9ac7fa03c98e8bea47a9928476e2b"
HF_ORIGIN = "https://huggingface.co"
VOICE_ID = "zf_001"
VOICE_NAME = "中文故事姐姐"
NATIVE_SAMPLE_RATE = 24000
MP3_SAMPLE_RATE = 44100
PINNED_PACKAGES = {
    "kokoro": "0.9.4",
    "misaki": "0.9.4",
    "torch": "2.6.0",
    "soundfile": "0.13.1",
    "numpy": "2.2.6",
    "transformers": "4.48.3",
    "huggingface-hub": "0.30.2",
}


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1], help="Game directory, local project root, or repository root (auto-detects voice-lines.js)")
    parser.add_argument("--cache-dir", type=Path, default=Path.home() / ".cache" / "cat-owl-kokoro", help="Reusable model cache, outside the deployment")
    parser.add_argument("--threads", type=int, default=2, help="CPU inference threads (default: 2)")
    parser.add_argument("--speed", type=float, default=0.92, help="Speech speed (default: 0.92)")
    parser.add_argument("--clip-timeout", type=int, default=120, help="Seconds allowed to synthesize one line")
    parser.add_argument("--load-timeout", type=int, default=600, help="Seconds allowed to download and load the model")
    parser.add_argument("--download-timeout", type=int, default=45, help="Hugging Face HTTP read timeout")
    parser.add_argument("--dry-run", action="store_true", help="Print corpus and cache statistics without model imports, downloads or writes")
    parser.add_argument("--limit", type=int, default=0, help="Generate only the first N lines for a smoke test; never writes the manifest when fewer than all lines")
    parser.add_argument("--force", action="store_true", help="Regenerate existing matching clips")
    args = parser.parse_args()
    if not 1 <= args.threads <= 16:
        parser.error("--threads must be between 1 and 16")
    if not 0.5 <= args.speed <= 1.5:
        parser.error("--speed must be between 0.5 and 1.5")
    if min(args.clip_timeout, args.load_timeout, args.download_timeout) <= 0:
        parser.error("Timeouts must be positive")
    if args.limit < 0:
        parser.error("--limit must be zero or positive")
    args.root = args.root.expanduser().resolve()
    args.cache_dir = args.cache_dir.expanduser().resolve()
    return args


def resolve_site_directory(root: Path) -> Path:
    for candidate in (root, root / "dist", root / "public" / "play" / "cat-owl"):
        if (candidate / "voice-lines.js").is_file():
            return candidate
    raise RuntimeError(f"Cannot find voice-lines.js under {root}, its dist/, or public/play/cat-owl/")


def speech_lines(site_dir: Path) -> list[str]:
    module = site_dir / "voice-lines.js"
    if not module.is_file():
        raise RuntimeError(f"Speech corpus module is missing: {module}")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is required to read voice-lines.js")
    source = """
import {pathToFileURL} from 'node:url';
const {voiceLines} = await import(pathToFileURL(process.argv[1]).href);
process.stdout.write(JSON.stringify(voiceLines()));
"""
    # The JavaScript module remains the single source of truth. The JSON is
    # temporary; exact text is retained as the manifest key without normalization.
    with tempfile.TemporaryDirectory(prefix="cat-owl-corpus-") as temporary:
        corpus_path = Path(temporary) / "corpus.json"
        with corpus_path.open("w", encoding="utf-8") as output:
            subprocess.run([node, "--input-type=module", "-e", source, str(module)], stdout=output, check=True, timeout=30)
        corpus = json.loads(corpus_path.read_text(encoding="utf-8"))
    if not isinstance(corpus, list) or not corpus:
        raise RuntimeError("voiceLines() must return a non-empty array")
    if any(not isinstance(line, str) or not line.strip() for line in corpus):
        raise RuntimeError("Every speech line must be a non-empty string")
    return list(dict.fromkeys(corpus))


def clip_name(text: str, speed: float) -> str:
    fingerprint = {
        "text": text,
        "model": REPO_ID,
        "revision": MODEL_REVISION,
        "voice": VOICE_ID,
        "speed": speed,
        "packages": PINNED_PACKAGES,
        "format": "mp3-44100-mono-128k-v1",
    }
    payload = json.dumps(fingerprint, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:24] + ".mp3"


def digest_file(path: Path) -> str:
    result = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


@contextmanager
def deadline(seconds: int, operation: str):
    """Bound downloads and inference on the Linux/Actions execution path."""
    if not hasattr(signal, "SIGALRM"):
        raise RuntimeError("This generator requires a POSIX runtime for bounded inference; use Linux or GitHub Actions")
    previous = signal.getsignal(signal.SIGALRM)

    def expired(_signum, _frame):
        raise TimeoutError(f"{operation} exceeded {seconds} seconds")

    signal.signal(signal.SIGALRM, expired)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, previous)


def verify_environment() -> dict[str, str]:
    if not (3, 10) <= sys.version_info[:2] < (3, 13):
        raise RuntimeError("The pinned Kokoro release requires Python 3.10–3.12")
    actual = {}
    mismatches = []
    for package, required in PINNED_PACKAGES.items():
        try:
            installed = metadata.version(package)
        except metadata.PackageNotFoundError:
            installed = "missing"
        actual[package] = installed
        # The official PyTorch CPU wheel adds +cpu to its public version.
        if installed.split("+")[0] != required:
            mismatches.append(f"{package}=={required} (found {installed})")
    if mismatches:
        raise RuntimeError("Install the fixed environment from scripts/VOICE.md first: " + "; ".join(mismatches))
    for binary in ("ffmpeg", "ffprobe"):
        if not shutil.which(binary):
            raise RuntimeError(f"{binary} is required; install the system ffmpeg package")
    return actual


def verify_mp3(path: Path) -> float:
    if not path.is_file() or path.stat().st_size < 1000:
        raise RuntimeError(f"Missing or empty audio: {path.name}")
    result = subprocess.run([
        "ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
        "stream=codec_name,sample_rate,channels:format=duration", "-of", "json", str(path),
    ], capture_output=True, text=True, check=True, timeout=15)
    probe = json.loads(result.stdout)
    streams = probe.get("streams", [])
    duration = float(probe.get("format", {}).get("duration", 0))
    if len(streams) != 1 or streams[0].get("codec_name") != "mp3" or streams[0].get("sample_rate") != str(MP3_SAMPLE_RATE) or streams[0].get("channels") != 1 or duration <= 0.1:
        raise RuntimeError(f"Audio verification failed: {path.name}")
    return duration


def load_pipeline(args: argparse.Namespace):
    os.environ["OMP_NUM_THREADS"] = str(args.threads)
    os.environ["MKL_NUM_THREADS"] = str(args.threads)
    os.environ["OPENBLAS_NUM_THREADS"] = str(args.threads)
    os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["HF_HUB_ETAG_TIMEOUT"] = str(min(args.download_timeout, 30))
    os.environ["HF_HUB_DOWNLOAD_TIMEOUT"] = str(args.download_timeout)
    endpoint = os.environ.get("HF_ENDPOINT", HF_ORIGIN).rstrip("/")
    if endpoint != HF_ORIGIN:
        raise RuntimeError("Only the official https://huggingface.co endpoint is supported; remove HF_ENDPOINT overrides")

    import torch
    from huggingface_hub import hf_hub_download
    from kokoro import KModel, KPipeline

    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    paths = {}
    with deadline(args.load_timeout, "Model download and initialization"):
        for filename in ("config.json", MODEL_FILENAME, f"voices/{VOICE_ID}.pt"):
            paths[filename] = Path(hf_hub_download(
                repo_id=REPO_ID,
                filename=filename,
                revision=MODEL_REVISION,
                cache_dir=str(args.cache_dir / "hub"),
                endpoint=HF_ORIGIN,
                token=False,
                etag_timeout=min(args.download_timeout, 30),
            ))
        if digest_file(paths[MODEL_FILENAME]) != MODEL_SHA256:
            raise RuntimeError("The downloaded model does not match the official model-card SHA-256")
        model = KModel(repo_id=REPO_ID, config=str(paths["config.json"]), model=str(paths[MODEL_FILENAME])).to("cpu").eval()
        pipeline = KPipeline(lang_code="z", repo_id=REPO_ID, model=model)
        voice = torch.load(paths[f"voices/{VOICE_ID}.pt"], map_location="cpu", weights_only=True)
    return pipeline, voice


def synthesize(pipeline, voice, text: str, destination: Path, args: argparse.Namespace) -> float:
    import numpy as np
    import soundfile as sf
    import torch

    # Read the plus signs in explanatory formulae naturally; the manifest key
    # still uses the original exact UI string.
    spoken_text = text.replace("＋", "，加上，")
    chunks = []
    with deadline(args.clip_timeout, "Speech synthesis"), torch.inference_mode():
        for result in pipeline(spoken_text, voice=voice, speed=args.speed, split_pattern=r"\n+"):
            audio = result.audio
            if audio is None:
                raise RuntimeError("Kokoro returned a result without audio")
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()
            waveform = np.asarray(audio, dtype=np.float32).reshape(-1)
            if not waveform.size or not np.isfinite(waveform).all():
                raise RuntimeError("Kokoro returned empty or non-finite samples")
            if chunks:
                chunks.append(np.zeros(round(NATIVE_SAMPLE_RATE * 0.08), dtype=np.float32))
            chunks.append(waveform)
    if not chunks:
        raise RuntimeError("No audio was produced for a speech line")
    chunks.append(np.zeros(round(NATIVE_SAMPLE_RATE * 0.12), dtype=np.float32))
    waveform = np.concatenate(chunks)
    peak = float(np.max(np.abs(waveform)))
    if peak < 0.001:
        raise RuntimeError("Synthesized speech is effectively silent")
    waveform = waveform / max(1.0, peak / 0.96)

    with tempfile.TemporaryDirectory(prefix=".kokoro-", dir=destination.parent) as temporary:
        temporary = Path(temporary)
        wav_path, mp3_path = temporary / "clip.wav", temporary / "clip.mp3"
        sf.write(wav_path, waveform, NATIVE_SAMPLE_RATE, subtype="PCM_16")
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav_path),
            "-map_metadata", "-1", "-ar", str(MP3_SAMPLE_RATE), "-ac", "1",
            "-c:a", "libmp3lame", "-b:a", "128k", str(mp3_path),
        ], capture_output=True, check=True, timeout=45)
        duration = verify_mp3(mp3_path)
        os.replace(mp3_path, destination)
    return duration


def write_manifest(site_dir: Path, clips: dict[str, str]) -> None:
    manifest = {
        "version": 1,
        "provider": "kokoro",
        "voiceId": VOICE_ID,
        "voiceName": VOICE_NAME,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "clips": clips,
    }
    target = site_dir / "voice-manifest.js"
    body = "// Generated by scripts/generate-cat-owl-kokoro.py; do not hand-edit.\nexport const VOICE_MANIFEST = " + json.dumps(manifest, ensure_ascii=False, indent=2) + ";\n"
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", prefix=".voice-manifest-", suffix=".js", dir=target.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(body)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, target)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


def main() -> int:
    args = arguments()
    site_dir = resolve_site_directory(args.root)
    lines = speech_lines(site_dir)
    output_dir = site_dir / "assets" / "voice"
    names = {line: clip_name(line, args.speed) for line in lines}
    selected = lines[:args.limit] if args.limit else lines
    summary = {
        "corpusLines": len(lines),
        "characters": sum(len(line) for line in lines),
        "longestLineCharacters": max(map(len, lines)),
        "selectedLines": len(selected),
        "existingClips": sum((output_dir / filename).is_file() for filename in names.values()),
        "provider": "kokoro",
        "voiceId": VOICE_ID,
        "modelRevision": MODEL_REVISION,
        "threads": args.threads,
        "speed": args.speed,
        "output": str(output_dir),
        "siteDirectory": str(site_dir),
        "manifest": str(site_dir / "voice-manifest.js"),
        "dryRun": args.dry_run,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    if args.dry_run:
        return 0
    versions = verify_environment()
    output_dir.mkdir(parents=True, exist_ok=True)
    args.cache_dir.mkdir(parents=True, exist_ok=True)
    pipeline = voice = None
    total_duration = 0.0
    generated = 0
    started = time.monotonic()
    for index, text in enumerate(selected, 1):
        destination = output_dir / names[text]
        reuse = destination.is_file() and not args.force
        if reuse:
            try:
                duration = verify_mp3(destination)
            except (RuntimeError, subprocess.SubprocessError, ValueError, KeyError):
                reuse = False
        if not reuse:
            if pipeline is None:
                print("Loading the pinned public Kokoro model on CPU…", flush=True)
                pipeline, voice = load_pipeline(args)
            duration = synthesize(pipeline, voice, text, destination, args)
            generated += 1
        total_duration += duration
        print(f"[{index}/{len(selected)}] {'cached' if reuse else 'generated'} {destination.name} ({duration:.2f}s)", flush=True)

    # Re-read the live module so parallel wording edits cannot publish a stale map.
    if speech_lines(site_dir) != lines:
        raise RuntimeError("The speech corpus changed during generation; rerun to complete it. The existing manifest was not replaced.")
    complete = len(selected) == len(lines)
    if complete:
        clips = {text: f"assets/voice/{names[text]}" for text in lines}
        write_manifest(site_dir, clips)
    print(json.dumps({
        "success": True,
        "generatedClips": generated,
        "cachedClips": len(selected) - generated,
        "audioSeconds": round(total_duration, 2),
        "elapsedSeconds": round(time.monotonic() - started, 2),
        "manifestWritten": complete,
        "packages": versions,
    }, ensure_ascii=False, indent=2), flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, TimeoutError, subprocess.SubprocessError, OSError, ValueError) as error:
        print(f"Audio generation failed: {error}", file=sys.stderr)
        print("The existing voice manifest was not replaced. Completed clips can be reused on the next run.", file=sys.stderr)
        raise SystemExit(1)
