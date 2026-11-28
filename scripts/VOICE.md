# 预生成中文朗读音频

## 当前默认：Qwen3-TTS / Serena

当前游戏使用中文预置音色 **Serena**。完整运行环境、固定模型版本和离线再生成命令见 [VOICE_QWEN.md](./VOICE_QWEN.md)。所有语音提前生成并随网站发布；访客无需等待在线合成，也不需要配置豆包或其他服务账号。

新录音为 **24 kHz、单声道、64 kbps MP3**，按原速播放。仅在语音合成输入和设备朗读中，对“长名字、长尾巴、长长的翅膀、长的名字”等表示长度的词定向纠音；页面与答案保持原字。“长大”等其他含义不做替换。

前端按当前题目阶段提前加载语音，使用浏览器缓存和最多 24 段／8 MiB 的会话音频缓存，并发请求最多 2 个。加载失败或 9 秒未完成时停止这次预载，点击仍直接播放原 MP3；命中缓存时从已准备的音频立即播放。换题会终止旧声音，预载完成不会自动出声。

Cloudflare 仅为内容哈希命名的音频设置一年浏览器缓存；页面、脚本和 manifest 不使用这条长期缓存规则。发布时保留旧音频，让仍打开旧页面的浏览器继续可用。

下方的 Kokoro 说明保留用于复现旧版音频；它已不是游戏当前的默认声音。豆包仍可通过文末的手动工作流选择性生成。

## 旧版 Kokoro 音频复现

游戏使用 `public/play/cat-owl/voice-lines.js` 中的 `voiceLines()` 作为唯一语料来源。生成脚本先通过 Node.js 导出临时 JSON，逐句生成 MP3，校验全部音频后才原子替换同目录的 `voice-manifest.js`。

MP3 随静态站点部署，手机通过普通音频播放能力播放，不依赖设备是否安装中文 TTS 音色。这个生成流程不使用付费服务、服务账号或 API key。

## 模型与音色

- 官方模型：[hexgrad/Kokoro-82M-v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)，模型卡标注 Apache-2.0。
- 官方中文样例：[samples/make_zh.py](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh/blob/main/samples/make_zh.py)。样例使用 `lang_code='z'`、`repo_id='hexgrad/Kokoro-82M-v1.1-zh'` 和 `zf_001`，原生采样率为 24000 Hz。
- 本项目固定音色为 `zf_001`，界面名称为“中文故事姐姐”。这是产品中的展示名称。
- 模型固定到 revision `01e7505bd6a7a2ac4975463114c3a7650a9f7218`，并核对官方模型卡公布的权重 SHA-256。
- 脚本只使用公开的 `https://huggingface.co` 模型下载入口，不调用在线推理服务；非官方 `HF_ENDPOINT` 会被拒绝。

## 固定运行环境

使用 Linux 或 macOS、Python **3.10–3.12**、Node.js **22+**、`ffmpeg`/`ffprobe`。GitHub Actions 可使用 Ubuntu + Python 3.11。Python 依赖装在独立虚拟环境中，不需要改网站的前端依赖。

先安装系统的 `ffmpeg`。Ubuntu 对应包为 `ffmpeg`；`libsndfile1` 可作为系统音频支持包一并安装。

```bash
python3 -m venv .venv-voice
.venv-voice/bin/python -m pip install \
  --index-url https://download.pytorch.org/whl/cpu \
  'torch==2.6.0'

.venv-voice/bin/python -m pip install \
  --index-url https://pypi.org/simple \
  'kokoro==0.9.4' \
  'misaki[zh]==0.9.4' \
  'soundfile==0.13.1' \
  'numpy==2.2.6' \
  'transformers==4.48.3' \
  'huggingface-hub==0.30.2'
```

`kokoro` 与 `misaki` 的版本来自各自的官方 PyPI 发布：[Kokoro 0.9.4](https://pypi.org/project/kokoro/0.9.4/)、[Misaki 0.9.4](https://pypi.org/project/misaki/0.9.4/)。脚本会检查以上直接依赖的版本；PyTorch 官方 CPU wheel 的 `+cpu` 后缀被接受。

## 执行

下面的命令在仓库根目录执行。先检查语料；干跑不导入模型、不下载权重、不创建音频，也不改 manifest：

```bash
python3 scripts/generate-cat-owl-kokoro.py --root public/play/cat-owl --dry-run
```

首次可仅生成一条音频进行试听。只生成部分语料时，不会发布新 manifest：

```bash
.venv-voice/bin/python scripts/generate-cat-owl-kokoro.py \
  --root public/play/cat-owl --threads 2 --limit 1
```

生成完整语料：

```bash
.venv-voice/bin/python scripts/generate-cat-owl-kokoro.py \
  --root public/play/cat-owl --threads 2
```

默认速度 `0.92`，适合慢慢听名字；可以通过 `--speed` 明确调整。相同的文字、音色、速度和固定模型版本会得到相同的文件名，下一次运行会复用已经校验通过的音频。需要重新合成时使用 `--force`。

`--root` 也支持直接传包含 `voice-lines.js` 的游戏目录、本地项目根目录（自动寻找 `dist/voice-lines.js`）、本地 `dist/`，或仓库根目录（自动寻找 `public/play/cat-owl/voice-lines.js`）。所有输出都会写回检测到的游戏目录。

## 输出与失败处理

- 仓库输出目录：`public/play/cat-owl/assets/voice/`；本地独立项目输出到 `dist/assets/voice/`。
- 格式：MP3、44100 Hz、单声道、128 kbps。模型先产生 24000 Hz 波形，再由 ffmpeg 转换。
- 文件名：基于原始文字、模型 revision、音色、速度、依赖版本和编码格式的 SHA-256 前 24 位。
- Manifest 键保持 UI 的**原始完整文字**；其值为 `assets/voice/<hash>.mp3`。
- 单句推理默认最多 120 秒；模型下载与初始化默认最多 600 秒；HTTP 读取最多 45 秒；ffmpeg 转码最多 45 秒。可通过脚本参数调整前三项。
- CPU 默认使用两条推理线程、一条 interop 线程，不启动并行模型实例。
- 权重默认缓存到 `~/.cache/cat-owl-kokoro`，可用 `--cache-dir` 指定现有缓存位置。
- 每条音频都会检查非静音波形，并用 ffprobe 校验 MP3 编码、采样率、声道和时长。
- 所有语料均生成成功，且生成期间语料没有变化，才会原子替换 manifest。失败时保留原 manifest，已完成的新音频可供重试复用。
- 不会自动删除旧音频，避免仍在使用旧页面的浏览器遇到资源丢失。

生成成功的 manifest 使用下列导出形状：

```js
export const VOICE_MANIFEST = {
  version: 1,
  provider: 'kokoro',
  voiceId: 'zf_001',
  voiceName: '中文故事姐姐',
  generatedAt: 'ISO 时间',
  clips: { '原始完整文字': 'assets/voice/<hash>.mp3' }
};
```

## 手动再生成与正常发布

生成好的 MP3 和 `voice-manifest.js` 一起提交到仓库。常规静态站点 CI 直接发布这些文件，**不安装模型依赖，也不在每次打包时重新合成音频**。

题目文案、讲解或音色需要调整时，维护者再手动运行生成脚本。也可以在专用、手动触发的 GitHub Actions 任务中运行；建议 `timeout-minutes: 25`，用 `actions/cache` 缓存 `~/.cache/cat-owl-kokoro` 和 pip 缓存，缓存键包含模型 revision 和固定依赖版本。

手动生成返回非零时停止本次音频更新，保留原 manifest。成功后将游戏目录中的 `voice-manifest.js` 与整个 `assets/voice/` 一并提交、发布，保持音频和文本版本一致。模型、虚拟环境、临时 WAV 和模型缓存不提交，也不进入静态站点。

设备试听仍需在目标华为手机上确认实际扬声器输出；桌面端文件校验不能代替真机音频试听。

## 切换为豆包音色

仓库的手动工作流 **Cat Owl Doubao Voice** 负责一次生成并发布整套豆包配音。默认采用官方“儿童绘本 3.0”音色，音色 ID 为 `multi_female_xiaoxue_v3_uranus_bigtts`。账户需已开通对应的火山引擎语音服务。

1. 在仓库的 **Settings → Secrets and variables → Actions** 添加仓库密钥 `DOUBAO_TTS_API_KEY`，值为火山引擎语音控制台提供的 API Key。
2. 在 **Actions → Cat Owl Doubao Voice → Run workflow** 手动运行。
3. 工作流校验生成器、逐句合成，完整成功后提交新的音频和 manifest，再调用现有 `CI` 工作流部署到 Cloudflare Pages。旧配音保留，生成中断时不会替换现有 manifest。

此工作流只在手动运行时调用豆包。API Key 仅进入生成步骤的环境变量，不会写入前端、manifest、音频文件或日志。语音费用按火山引擎账户实际开通服务计费；游戏访客点播放时只读取静态音频。

也可以在已安全配置环境变量的执行环境中运行：

```bash
node scripts/generate-cat-owl-voice.mjs --root public/play/cat-owl --dry-run
node scripts/generate-cat-owl-voice.mjs --root public/play/cat-owl --write
```

豆包生成器输出 MP3 / 44100 Hz / 160 kbps，使用官方 3.0 HTTP 接口，收到正常结束事件并验证完整 MP3 帧后才接受音频。脚本不自动重试服务请求，避免因隐式重试重复产生用量。

官方接口文档：<https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming?lang=zh>；音色列表：<https://docs.volcengine.com/docs/doubao-voice/voice-list-3-0-1?lang=zh>。

## 播放兼容检查

```bash
node --test scripts/test-audio-player.mjs scripts/test-cat-owl-voice.mjs
```

前端优先使用同源 MP3；没有录音时才检查设备可用的中文音色。播放器始终复用同一个 audio 元素，在真实点击处理期间直接调用 play()，处理播放被拦截、加载失败、等待超时、原生暂停，以及切题／连点时旧请求的迟到回调。不会把缺少中文语音引擎误报为已开始播放。
