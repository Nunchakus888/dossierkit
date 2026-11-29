import { ANIMALS, LESSONS, BONUS, makeName, explainMix } from './game-data.js?v=4';

// Keep every spoken line in this shared corpus so generated audio and UI stay in sync.
export const SPEECH = Object.freeze({
  cat: '猫。小猫喵喵叫。',
  owl: '猫头鹰。猫头鹰是一种鸟。',
  welcome: '声音打开啦。我们一起猜一猜吧。',
  test: '准备好了吗？我们一起看一看，猜一猜吧。',
  mix: '点一下换头，点一下换身体，拼出你的新朋友吧。',
  choices: '你觉得是哪个名字？点小喇叭听一听，再选一个。',
  build: '你觉得是哪个名字？',
  retry: '再看看它的头和身体，换一个名字试试吧。',
  finish: '你完成啦！这些名字真有趣。再去拼一个新朋友吧。',
});

// A named greeting is used only when that exact name has a prepared recording.
export const RECORDED_GREETINGS = Object.freeze({
  '米奇': Object.freeze({
    welcome: '米奇，声音打开啦。我们一起猜一猜吧。',
    test: '米奇，准备好了吗？我们一起看一看，猜一猜吧。',
    finish: '米奇，你完成啦！这些名字真有趣。再去拼一个新朋友吧。',
  }),
});

// Hints identify one visible part at a time; none gives away the complete name.
export const QUIZ_SPEECH = Object.freeze({
  lookHead: '看看图里的头，和哪位朋友最像？点一张小卡片。',
  lookBody: '看看图里的身体，和哪位朋友最像？点一张小卡片。',
  headFound: '头找对啦！再找找身体吧。',
  bothFound: '两部分都找到了！再想想它的名字，去选一选吧。',
  bothBuilt: '两部分都找到了！',
  retryHead: '还不太像。再看看耳朵、眼睛和嘴，慢慢找。',
  retryBody: '再看看翅膀、脚和尾巴，慢慢找。',
  retryChoice: '没关系，再想一想。你可以听听名字，再选一次。',
  retryBuild: '没关系，再想一想。',
  sourceHead: '亮起来的部分，就是从这张图取来的头。',
  sourceBody: '亮起来的部分，就是从这张图取来的身体。',
  sourceBothFound: '头和身体都找到了！这轮要保留两张来源卡的完整名字，再去选一选吧。',
  sourceBothBuilt: '两部分都找到了！',
});

export function bonusSpeech(bonus) {
  return `${bonus.segments.join('，')}。${bonus.explanation}`;
}

export function voiceLines() {
  const lines = new Set([...Object.values(SPEECH), ...Object.values(QUIZ_SPEECH)]);
  for (const greetings of Object.values(RECORDED_GREETINGS)) {
    Object.values(greetings).forEach(line => lines.add(line));
  }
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
