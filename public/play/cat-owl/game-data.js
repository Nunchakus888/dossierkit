/**
 * Original, child-friendly prompts inspired by the cat / owl head-swap word game.
 * Animal recognition and pretend name-building are intentionally kept distinct.
 */

export const ANIMALS = {
  cat: { name: '猫', pinyin: 'māo' },
  owl: { name: '猫头鹰', pinyin: 'māo tóu yīng' },
  eagle: { name: '鹰', pinyin: 'yīng' },
};

function animal(id) {
  if (!Object.prototype.hasOwnProperty.call(ANIMALS, id)) {
    throw new RangeError(`Unknown animal: ${String(id)}`);
  }
  return ANIMALS[id];
}

/**
 * Return the familiar animal name for an unchanged animal by default.
 * literal=true keeps both source names, even when the animal looks unchanged.
 * cat + eagle deliberately produces the written word 猫头鹰 as a wordplay;
 * use explainMix() to distinguish this pretend creature from a real owl.
 */
export function makeName(head, body, { literal = false } = {}) {
  const headAnimal = animal(head);
  const bodyAnimal = animal(body);
  if (head === body && !literal) return headAnimal.name;
  return `${headAnimal.name}头${bodyAnimal.name}`;
}

/** A short explanation suitable for the free-play builder's result panel. */
export function explainMix(head, body, { literal = false } = {}) {
  const headName = animal(head).name;
  const bodyName = animal(body).name;
  if (head === 'cat' && body === 'eagle') {
    return '猫的头，加上鹰的身体，名字可以拼成“猫头鹰”。这是我们拼出来的想象动物；真正的猫头鹰有自己的头和身体哦！';
  }
  if (head === body && !literal) {
    return `${headName}的头和身体在一起，还是我们认识的${headName}呀！`;
  }
  if (head === body) {
    return `${headName}的头，加上${bodyName}的身体，按拼名字的规则叫“${makeName(head, body, { literal: true })}”。它看起来还是${headName}。`;
  }
  return `${headName}的头，加上${bodyName}的身体，合起来念：“${makeName(head, body)}”！`;
}

export const LESSONS = [
  {
    id: 'hello-cat',
    head: 'cat',
    body: 'cat',
    phase: '认识朋友',
    question: '这是谁呀？',
    answer: '猫',
    choices: ['猫', '猫头鹰', '鹰'],
    hint: '看看小耳朵、胡须和长尾巴。它会“喵喵”叫。',
    explanation: '对啦，是猫！先记住它的小耳朵、胡须和长尾巴。',
    segments: ['猫'],
    speech: '这是谁呀？你可以先说出它的名字，再点一个答案。',
  },
  {
    id: 'hello-owl',
    head: 'owl',
    body: 'owl',
    phase: '认识朋友',
    question: '这位朋友叫什么？',
    answer: '猫头鹰',
    choices: ['鹰', '猫头鹰', '猫'],
    hint: '它有圆圆的大眼睛，身体上长着羽毛。名字里有三个字。',
    explanation: '是猫头鹰！“猫头鹰”是它自己的名字，它是一种鸟。',
    segments: ['猫头鹰'],
    speech: '这位朋友叫什么？看一看它圆圆的大眼睛。',
  },
  {
    id: 'hello-eagle',
    head: 'eagle',
    body: 'eagle',
    phase: '认识朋友',
    question: '又来了一位新朋友！',
    answer: '鹰',
    choices: ['猫头鹰', '猫', '鹰'],
    hint: '这位朋友有弯弯的嘴、大翅膀和爪子。它是鹰。',
    explanation: '欢迎鹰！现在，猫、猫头鹰和鹰都到齐啦。',
    segments: ['鹰'],
    speech: '又来了一位新朋友。你知道它的名字吗？不知道也没关系，可以点提示。',
  },
  {
    id: 'eagle-headed-cat',
    head: 'eagle',
    body: 'cat',
    phase: '换头魔法',
    question: '咦，谁换了个头？',
    answer: '鹰头猫',
    choices: ['猫头鹰', '鹰头猫', '猫头猫'],
    hint: '先看头：是鹰。再看身体：是猫。试着把名字接起来。',
    explanation: '鹰的头，加上猫的身体，名字就拼成“鹰头猫”！这是我们的想象动物。',
    segments: ['鹰', '头', '猫'],
    speech: '换头魔法开始啦！先说头是谁的，再说身体是谁的。它的名字怎么拼？',
  },
  {
    id: 'cat-headed-owl',
    head: 'cat',
    body: 'owl',
    phase: '换头魔法',
    question: '猫咪怎么长翅膀了？',
    answer: '猫头猫头鹰',
    choices: ['猫头猫头鹰', '猫头鹰头猫', '鹰头猫头鹰'],
    hint: '头上有猫的耳朵和胡须，身体是圆圆的猫头鹰。',
    explanation: '猫的头，加上猫头鹰的身体：猫、头、猫头鹰。连起来就是“猫头猫头鹰”！',
    segments: ['猫', '头', '猫头鹰'],
    speech: '猫咪怎么长翅膀了？看看它的头和身体，选一个拼起来的名字。',
  },
  {
    id: 'eagle-headed-owl',
    head: 'eagle',
    body: 'owl',
    phase: '换头魔法',
    question: '这次，换成谁的头了？',
    answer: '鹰头猫头鹰',
    choices: ['猫头鹰头鹰', '猫头猫头鹰', '鹰头猫头鹰'],
    hint: '白白的头、弯弯的嘴来自鹰。圆圆的身体来自猫头鹰。',
    explanation: '鹰的头，加上猫头鹰的身体，叫“鹰头猫头鹰”。慢慢念也很棒！',
    segments: ['鹰', '头', '猫头鹰'],
    speech: '这次，换成谁的头了？先看头，再看身体，慢慢想。',
  },
  {
    id: 'owl-headed-cat',
    head: 'owl',
    body: 'cat',
    phase: '换头魔法',
    question: '大眼睛，长尾巴！',
    answer: '猫头鹰头猫',
    choices: ['鹰头猫', '猫头鹰头猫', '猫头猫头鹰'],
    hint: '大眼睛的头来自猫头鹰，长尾巴的身体来自猫。',
    explanation: '猫头鹰的头，加上猫的身体，叫“猫头鹰头猫”。它和前面的猫头猫头鹰正好换过来啦！',
    segments: ['猫头鹰', '头', '猫'],
    speech: '大眼睛，长尾巴。这只想象动物的名字怎么拼？',
  },
  {
    id: 'owl-headed-eagle',
    head: 'owl',
    body: 'eagle',
    phase: '换头魔法',
    question: '看看这双大翅膀！',
    answer: '猫头鹰头鹰',
    choices: ['猫头鹰头鹰', '鹰头猫头鹰', '猫头鹰头猫'],
    hint: '头来自猫头鹰，有大翅膀的身体来自鹰。',
    explanation: '猫头鹰的头，加上鹰的身体，叫“猫头鹰头鹰”。你已经会拼很长的名字了！',
    segments: ['猫头鹰', '头', '鹰'],
    speech: '看看这双大翅膀！它的头和身体，分别是谁的呢？',
  },
  {
    id: 'owl-name-stack',
    head: 'owl',
    body: 'owl',
    phase: '名字叠叠乐',
    literal: true,
    question: '把头和身体的名字都念出来！',
    answer: '猫头鹰头猫头鹰',
    choices: ['猫头鹰头猫', '猫头猫头鹰', '猫头鹰头猫头鹰'],
    hint: '头是猫头鹰的，身体也是猫头鹰的。按“谁＋头＋谁”接起来。',
    explanation: '猫头鹰、头、猫头鹰！长名字是“猫头鹰头猫头鹰”。看起来还是猫头鹰，只是这次把两边的名字都念出来啦。',
    segments: ['猫头鹰', '头', '猫头鹰'],
    speech: '这一题玩拼名字。把头和身体的名字都念出来：谁的头，加上谁的身体？',
  },
  {
    id: 'back-to-cat',
    head: 'cat',
    body: 'cat',
    phase: '惊喜时刻',
    question: '老朋友回来啦，它是谁？',
    answer: '猫',
    choices: ['猫头鹰', '猫', '鹰头猫'],
    hint: '没有换头哦！看看耳朵、胡须和长尾巴。',
    explanation: '哈哈，还是猫！绕了一大圈，老朋友又回来了。叫它“猫”就对啦。',
    segments: ['猫'],
    speech: '老朋友回来啦。这次不用拼长名字，它是谁呀？',
  },
];

/** Optional grown-up-and-child bonus; never required to finish the main game. */
export const BONUS = [
  {
    id: 'bonus-cat-from-hybrid',
    head: 'cat',
    body: 'cat',
    phase: '亲子彩蛋',
    optional: true,
    question: '把来源的名字完整接起来，会叫什么？',
    answer: '猫头猫头鹰头猫',
    choices: ['猫头鹰头猫', '猫头猫头鹰头猫', '鹰头猫头鹰头猫'],
    hint: '拿“猫头猫头鹰”的头，放到猫的身体上。保留两个来源的完整名字。',
    explanation: '“猫头猫头鹰”的头是猫头，加上猫的身体，还是一只猫。把来源名字完整保留下来：猫头猫头鹰＋头＋猫！',
    segments: ['猫头猫头鹰', '头', '猫'],
    speech: '亲子彩蛋。拿猫头猫头鹰的头，放到猫的身体上。把来源的名字完整接起来，会叫什么？',
    sources: {
      head: { head: 'cat', body: 'owl', name: '猫头猫头鹰' },
      body: { head: 'cat', body: 'cat', name: '猫' },
    },
  },
  {
    id: 'bonus-cat-from-two-hybrids',
    head: 'cat',
    body: 'cat',
    phase: '亲子彩蛋',
    optional: true,
    question: '两位换头朋友，还能拼出谁？',
    answer: '猫头猫头鹰头猫头鹰头猫',
    choices: ['猫头鹰头猫头猫头鹰', '鹰头猫头鹰头猫头猫', '猫头猫头鹰头猫头鹰头猫'],
    hint: '拿“猫头猫头鹰”的头，再拿“猫头鹰头猫”的身体。把来源的名字接起来。',
    explanation: '前一位提供猫头，后一位提供猫身，拼完还是猫。保留完整来源：猫头猫头鹰＋头＋猫头鹰头猫。长名字也可以分成三段慢慢念！',
    segments: ['猫头猫头鹰', '头', '猫头鹰头猫'],
    speech: '拿猫头猫头鹰的头，加上猫头鹰头猫的身体。保留两个来源的完整名字，慢慢念出来吧。',
    sources: {
      head: { head: 'cat', body: 'owl', name: '猫头猫头鹰' },
      body: { head: 'owl', body: 'cat', name: '猫头鹰头猫' },
    },
  },
];
