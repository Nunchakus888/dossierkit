# Qwen3 中文配音：手动离线生成

网页直接播放预生成 MP3。手机不加载模型，也不依赖系统语音引擎。正常网站构建和发布只复制已生成的音频；**不要在常规 CI 中重新跑语音模型**。

当前生成配置是官方 `Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice`、中文预设音色 `Serena`、CPU、BF16、4 线程、按文本长度配对的 batch 2。官方对 Serena 的描述是温暖、温柔的年轻女声；Vivian 是明亮的年轻女声。模型采用 Apache-2.0 许可。

0.6B 的官方实现会忽略 `instruct`，因此脚本没有假装提供文字情绪控制，也没有使用参考音频或声音克隆。这个接口没有公开的 phoneme / 发音字典输入；多音字处理见下文。

## 一次性准备独立环境

使用 Python 3.12，与旧 Kokoro 环境分开。系统需要 Node.js、ffmpeg、ffprobe；生成阶段只使用 CPU。

```sh
python3.12 -m venv /data/cat-owl-qwen-env
/data/cat-owl-qwen-env/bin/pip install torch==2.6.0+cpu torchaudio==2.6.0+cpu --index-url https://download.pytorch.org/whl/cpu
/data/cat-owl-qwen-env/bin/pip install qwen-tts==0.1.1 transformers==4.57.3 accelerate==1.12.0 numpy==2.2.6 soundfile==0.13.1 onnxruntime==1.32.0 huggingface-hub==0.36.2
```

模型下载与生成分开进行。使用 Hugging Face 官方公开仓库和已固定的 revision，无需服务账号或 API key。下载阶段仅下载文件，不导入 Qwen / ONNX Runtime。

```sh
HF_HUB_DISABLE_TELEMETRY=1 /data/cat-owl-qwen-env/bin/python - <<'PY'
from huggingface_hub import snapshot_download
print(snapshot_download(
    repo_id="Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice",
    revision="85e237c12c027371202489a0ec509ded67b5e4b5",
    cache_dir="/data/cat-owl-qwen-model-cache",
    max_workers=2,
))
PY
```

记录输出的完整 snapshot 路径，传给下面的 `--model-dir`。主权重与 speech tokenizer 权重合计约 2.32 GiB；环境和缓存需要额外磁盘空间。请将环境和模型缓存放在普通磁盘上；RAM tmpfs 中的大文件会占用可用内存，内存紧张时 CPU 推理可能显著变慢。

## 手动重新生成

从网站仓库根目录运行。先确定文案已锁定，避免在模型生成时修改 `voice-lines.js`、`game-data.js` 或其导入的语料。

```sh
python scripts/generate-cat-owl-qwen.py --root public/play/cat-owl --dry-run
```

正式命令以已经下载好的模型路径为例：

```sh
unshare --user --map-root-user --net /data/cat-owl-qwen-env/bin/python -u scripts/generate-cat-owl-qwen.py \
  --root public/play/cat-owl \
  --model-dir /data/cat-owl-qwen-model-cache/models--Qwen--Qwen3-TTS-12Hz-0.6B-CustomVoice/snapshots/85e237c12c027371202489a0ec509ded67b5e4b5 \
  --speaker Serena --dtype bfloat16 --threads 4 --batch-size 2
```

`--root` 也支持本地项目目录（自动找 `dist/voice-lines.js`）、游戏文件所在目录，以及包含 `public/play/cat-owl/` 的仓库根目录。

`unshare --net` 为推理进程创建没有外网接口的网络空间。若宿主系统不允许创建这种空间，应在已有的离线容器或等价无网络执行环境中运行；不需要给推理进程开外网。生成器本身不下载任何模型，只读取指定本地 snapshot，并在加载前启用 `HF_HUB_OFFLINE=1`、`HF_HUB_DISABLE_TELEMETRY=1`、`ORT_DISABLE_TELEMETRY=1`、`GRADIO_ANALYTICS_ENABLED=False`。ONNX Runtime 还会显式调用 `disable_telemetry_events()`。

BF16 已在支持 AVX512_BF16 的 AMD EPYC CPU 上实测运行。无 BF16 支持的 CPU 可改用 `--dtype float32`，但内存和耗时会增加，应先用 `--limit 2` 做局部试跑；局部试跑不会写完整 manifest。

每批完成后，生成器释放波形引用、运行垃圾回收，并在 Linux 上尝试 `malloc_trim(0)` 归还空闲 CPU 内存页。如果较长句子仍因内存紧张明显变慢，可安全结束本次运行后，以 `--batch-size 1` 续跑；已完成的音频哈希和缓存保持不变。不要同时启动两个模型进程。

## 缓存与发布语义

输入来自 `voice-lines.js` 的 `voiceLines()`，逐字保留为 manifest 键。文件名的哈希覆盖原文、合成输入、模型 revision、音色、精度、随机种子、关键依赖版本、编码与响度参数。再次运行会校验并复用已有匹配的 MP3，失败后已经完成的条目可以继续使用。需要整体重做时更换 `--cache-version`，再次续跑时保留同一个值。

输出格式为 **24,000 Hz、单声道、64 kbps MP3**。模型原生采样率是 24,000 Hz；不改变语速或音高，网页按 1× 播放。ffmpeg 将响度统一到目标 -18 LUFS，true peak 上限 -1.5 dB。

只有当前全部语料生成成功、每个 MP3 可解析，并且结束时重新读取的语料与开始时相同时，才会原子替换 `voice-manifest.js`。Manifest 的 provider 为 `qwen`，voiceId 为 `Serena`，voiceName 为 `中文陪伴女声（Serena）`，同时记录模型及 revision。部分失败保留原 manifest。

提交新增的 `assets/voice/*.mp3` 与更新的 `voice-manifest.js`，正常打包无需安装 Python 或下载模型。本次发布保留旧音频，避免仍在使用缓存旧页面的浏览器请求音频时遇到 404；后续按发布保留策略人工整理。

## “长”读 cháng

仅在传入模型前，对已经明确表示长度的词做同音替换：

| 显示与 manifest 原文 | 仅供模型合成的输入 |
|---|---|
| 长名字 | 常名字 |
| 长尾巴 | 常尾巴 |
| 长长的翅膀 | 常常的翅膀 |
| 很长的名字 | 很常的名字 |
| 长长的名字 | 常常的名字 |
| 长的名字 | 常的名字 |

这不是全局替换“长”，也不是将整句话改为拼音；“长大”等词保留原样。对没有句末标点的独立动物名字，合成输入还会补上句号，让模型明确结束一句。页面显示、答题文本和查询 MP3 用的原文均不变。新增长度表达应补充明确词组，并实际试听。

## 已测性能与听感边界

在 AMD EPYC 9V74 CPU 上，同两句、同 Serena 音色、同 BF16 精度测试：

| 批量与线程 | 音频合计 | 推理耗时 | RTF |
|---|---:|---:|---:|
| batch 2、4 线程 | 8.16 秒 | 16.29 秒 | 2.00 |
| batch 2、2 线程 | 8.16 秒 | 21.77 秒 | 2.67 |

RTF 为推理耗时除以音频时长。四条单独生成的样本平均 RTF 约 3.30，峰值 RSS 约 3.38 GiB。长句全量生成会有不同的时长与内存峰值，日志会逐批报告。

可解析、非静音、数值有限和 RTF 只验证技术可用性。声音自然度、标准普通话腔调、是否完整读出复合动物名，以及“长”的实际读音，都需要真正播放试听；这些指标不能代替听感确认。

## 官方来源

- [Qwen3-TTS 官方仓库](https://github.com/QwenLM/Qwen3-TTS)
- [0.6B CustomVoice 模型、音色说明与许可](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice)
- [官方接口实现：批量输入与 0.6B instruct 限制](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/inference/qwen3_tts_model.py)
- [ONNX Runtime 官方遥测关闭说明](https://github.com/microsoft/onnxruntime/blob/main/docs/Privacy.md)
