import { ANIMALS, LESSONS, BONUS, makeName, explainMix } from './game-data.js?v=2';

// Keep every spoken line in this shared corpus so generated audio and UI stay in sync.
export const SPEECH = Object.freeze({
  cat: '猫。小猫喵喵叫。',
  owl: '猫头鹰。猫头鹰是一种鸟。',
  welcome: '米奇，声音打开啦。我们一起慢慢猜。',
  test: '米奇，听到我了吗？我们一起看一看，猜一猜吧。',
  mix: '点一下换头，点一下换身体，拼出你的新朋友吧。',
  choices: '选项来啦。可以点小喇叭听名字，再选一个。',
  retry: '再看看头和身体，慢慢想。也可以先说出来，再点揭晓。',
  finish: '米奇，小小脑袋，大大想象！十轮都完成啦。去拼出你的新朋友吧。',
});

export function bonusSpeech(bonus) {
  return `${bonus.segments.join('，')}。${bonus.explanation}`;
}

export function voiceLines() {
  const lines = new Set(Object.values(SPEECH));
  for (const lesson of LESSONS) {
    [lesson.speech, lesson.hint, lesson.answer, lesson.explanation, ...lesson.choices].forEach(line => lines.add(line));
  }
  for (const head of Object.keys(ANIMALS)) {
    for (const body of Object.keys(ANIMALS)) {
      for (const literal of [false, true]) {
        lines.add(makeName(head, body, { literal }));
        lines.add(explainMix(head, body, { literal }));
      }
    }
  }
  for (const bonus of BONUS) lines.add(bonusSpeech(bonus));
  return [...lines].filter(Boolean);
}
