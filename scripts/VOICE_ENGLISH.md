# 通关英语：三个动物、九条录音

英语模块使用独立的 `english-voice-manifest.js` 和 `assets/voice/en-*.mp3`，与中文配音分开维护。

## 文案与语言

下列字符串是页面调用和 manifest 的精确 key，大小写、空格及标点均保留：

| 用途 | 猫 | 猫头鹰 | 鹰 |
|---|---|---|---|
| 听单词 | `Cat.` | `Owl.` | `Eagle.` |
| 拼字母 | `C. A. T. Cat.` | `O. W. L. Owl.` | `E. A. G. L. E. Eagle.` |
| 读小句子 | `It's a cat.` | `It's an owl.` | `It's an eagle.` |

“拼字母”读的是字母名称，随后读完整单词；它不是逐音素的自然拼读课程。为避免完整单词被前面的字母语境影响，这三条录音分别生成字母串与完整单词，中间加入 0.4 秒停顿，最后编码成同一个 MP3。合成输入仅使用英文，不加入中文谐音提示。

当前音色为官方 Qwen3-TTS 的 **Aiden**，官方描述为原生英语的美式男声。Ryan 也是原生英语音色，可通过生成参数选择；当前发布默认 Aiden。0.6B 模型不支持 `instruct` 情绪控制，本脚本没有传入或声称使用该功能。

## 生成

复用 [VOICE_QWEN.md](VOICE_QWEN.md) 中的独立环境与已经下载的官方 0.6B CustomVoice 模型。无需再下载另一套英语模型，也不使用外部语音 API。`generate-cat-owl-english.py` 只读复用同目录 `generate-cat-owl-qwen.py` 的离线加载、MP3 编码和内存回收函数，请保留这两个脚本在同一目录。

从网站仓库根目录先检查九个 key：

```sh
python scripts/generate-cat-owl-english.py --root public/play/cat-owl --dry-run
```

完整生成命令：

```sh
unshare --user --map-root-user --net /data/cat-owl-qwen-env/bin/python -u scripts/generate-cat-owl-english.py \
  --root public/play/cat-owl \
  --model-dir /data/cat-owl-qwen-model-cache/models--Qwen--Qwen3-TTS-12Hz-0.6B-CustomVoice/snapshots/85e237c12c027371202489a0ec509ded67b5e4b5 \
  --speaker Aiden --dtype bfloat16 --threads 4
```

本地项目目录也可直接传给 `--root`，脚本会寻找 `dist/voice-lines.js` 来定位游戏目录。可用 `--only 'Cat.' 'O. W. L. Owl.'` 生成少量样本；部分生成不会写完整英语 manifest。再次完整运行会复用已验证的哈希音频。

推理只读取 `--model-dir` 指定的本地文件，关闭 Hugging Face、ONNX Runtime 和 Gradio 遥测，并运行在无外网的网络空间中。不将环境或模型依赖加入正常网页 CI；日常构建只复制已生成 MP3。

## 格式与前端约定

音频为 **24 kHz、单声道、64 kbps MP3**，使用统一响度处理，保持 1× 语速，不调整音高。文件名带 `en-` 前缀，哈希覆盖原文、实际合成输入、模型及版本、音色、语言、精度、随机种子和编码配置。

全部九条校验成功后，脚本原子替换 `english-voice-manifest.js`，导出：

```js
export const ENGLISH_VOICE_MANIFEST = {
  version: 1,
  provider: 'qwen',
  voiceId: 'Aiden',
  language: 'English',
  locale: 'en-US',
  // 还包含 voiceName、model、modelRevision、generatedAt。
  clips: {
    'Cat.': 'assets/voice/en-<hash>.mp3',
    // 其余八个 key 同上表；所有值都是相对路径字符串。
  },
};
```

前端显式传递英文语言，例如 `speak('Cat.', {lang: 'en-US'})`，以便在需要设备语音回退时仍选择英语。录音与设备回退都不应改变页面上显示的单词或拼写。

脚本只写 `en-*.mp3` 和英语 manifest，不更改中文 manifest 或任何既有中文录音。完整发布时保留旧资源，避免缓存页面出现音频 404。

## 验证边界

每条文件检查 MP3 格式、采样率、声道与有效时长，生成时检查非静音和数值有限。短独词和拼字母需要先做样本检查；ASR 可辅助发现明显漏词或循环，但不能代替真人对口音、清晰度和自然度的试听。

官方来源：[模型卡与音色列表](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice)、[Qwen3-TTS 官方接口](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/inference/qwen3_tts_model.py)。
