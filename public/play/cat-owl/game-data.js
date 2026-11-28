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
    hint: '看看耳朵的形状、脸旁的胡须，还有身后的长尾巴。',
    explanation: '对啦，是猫！先记住它的小耳朵、胡须和长尾巴。',
    segments: ['猫'],
    speech: '这是谁呀？先看一看，再说说你的答案。',
  },
  {
    id: 'hello-owl',
    head: 'owl',
    body: 'owl',
    phase: '认识朋友',
    question: '这位朋友叫什么？',
    answer: '猫头鹰',
    choices: ['鹰', '猫头鹰', '猫'],
    hint: '注意它圆圆的大眼睛，再看看身体上的羽毛花纹。',
    explanation: '是猫头鹰！“猫头鹰”是它自己的名字，它是一种鸟。',
    segments: ['猫头鹰'],
    speech: '这位朋友叫什么？想好以后，可以先说给身边的人听。',
  },
  {
    id: 'hello-eagle',
    head: 'eagle',
    body: 'eagle',
    phase: '认识朋友',
    question: '新朋友叫什么？',
    answer: '鹰',
    choices: ['猫头鹰', '猫', '鹰'],
    hint: '看看它弯弯的嘴、白白的头和大大的爪子。',
    explanation: '欢迎鹰！现在，猫、猫头鹰和鹰都到齐啦。',
    segments: ['鹰'],
    speech: '新朋友叫什么？先自己想一想，慢慢来。',
  },
  {
    id: 'eagle-headed-cat',
    head: 'eagle',
    body: 'cat',
    phase: '换头魔法',
    question: '咦，谁换了个头？',
    answer: '鹰头猫',
    choices: ['猫头鹰', '鹰头猫', '猫头猫'],
    hint: '看看弯弯的嘴，再看看身上的毛和身后的长尾巴。',
    explanation: '鹰的头，加上猫的身体，名字就拼成“鹰头猫”！这是我们的想象动物。',
    segments: ['鹰', '头', '猫'],
    speech: '换头魔法开始啦！这位新朋友可以叫什么？先自己想一想。',
  },
  {
    id: 'cat-headed-owl',
    head: 'cat',
    body: 'owl',
    phase: '换头魔法',
    question: '咦，哪里变了？',
    answer: '猫头猫头鹰',
    choices: ['猫头猫头鹰', '猫头鹰头猫', '鹰头猫头鹰'],
    hint: '留意脸旁的胡须，再看看圆圆的身体和两边的翅膀。',
    explanation: '猫的头，加上猫头鹰的身体：猫、头、猫头鹰。连起来就是“猫头猫头鹰”！',
    segments: ['猫', '头', '猫头鹰'],
    speech: '又来了一位换头朋友。你想给它起什么名字？',
  },
  {
    id: 'eagle-headed-owl',
    head: 'eagle',
    body: 'owl',
    phase: '换头魔法',
    question: '这次，换成谁的头了？',
    answer: '鹰头猫头鹰',
    choices: ['猫头鹰头鹰', '猫头猫头鹰', '鹰头猫头鹰'],
    hint: '看看白白的头、弯弯的嘴，再留意圆圆的身体和羽毛花纹。',
    explanation: '鹰的头，加上猫头鹰的身体，叫“鹰头猫头鹰”。慢慢念也很棒！',
    segments: ['鹰', '头', '猫头鹰'],
    speech: '这次又是谁呢？先看看图片，说说你的想法。',
  },
  {
    id: 'owl-headed-cat',
    head: 'owl',
    body: 'cat',
    phase: '换头魔法',
    question: '这位朋友叫什么？',
    answer: '猫头鹰头猫',
    choices: ['鹰头猫', '猫头鹰头猫', '猫头猫头鹰'],
    hint: '先观察眼睛和嘴，再看看四只脚和身后的长尾巴。',
    explanation: '猫头鹰的头，加上猫的身体，叫“猫头鹰头猫”。它和前面的猫头猫头鹰正好换过来啦！',
    segments: ['猫头鹰', '头', '猫'],
    speech: '这位朋友叫什么？想好了就说出来吧。',
  },
  {
    id: 'owl-headed-eagle',
    head: 'owl',
    body: 'eagle',
    phase: '换头魔法',
    question: '这次怎么叫呢？',
    answer: '猫头鹰头鹰',
    choices: ['猫头鹰头鹰', '鹰头猫头鹰', '猫头鹰头猫'],
    hint: '留意圆圆的大眼睛，再看看长长的翅膀和大爪子。',
    explanation: '猫头鹰的头，加上鹰的身体，叫“猫头鹰头鹰”。你已经会拼很长的名字了！',
    segments: ['猫头鹰', '头', '鹰'],
    speech: '这次怎么叫呢？可以慢慢想一想。',
  },
  {
    id: 'owl-name-stack',
    head: 'owl',
    body: 'owl',
    phase: '名字叠叠乐',
    literal: true,
    question: '这次，试试一个长名字？',
    answer: '猫头鹰头猫头鹰',
    choices: ['猫头鹰头猫', '猫头猫头鹰', '猫头鹰头猫头鹰'],
    hint: '仔细看看：头和身体，像不像来自同一种朋友？',
    explanation: '猫头鹰、头、猫头鹰！长名字是“猫头鹰头猫头鹰”。看起来还是猫头鹰，只是这次把两边的名字都念出来啦。',
    segments: ['猫头鹰', '头', '猫头鹰'],
    speech: '这次试着给它起一个长名字。你会怎么叫它？',
  },
  {
    id: 'back-to-cat',
    head: 'cat',
    body: 'cat',
    phase: '惊喜时刻',
    question: '这是谁呀？',
    answer: '猫',
    choices: ['猫头鹰', '猫', '鹰头猫'],
    hint: '看看耳朵的形状、脸旁的胡须，还有那条长尾巴。',
    explanation: '哈哈，还是猫！绕了一大圈，老朋友又回来了。叫它“猫”就对啦。',
    segments: ['猫'],
    speech: '这是谁呀？先看一看，再说说你的答案。',
  },
];

// Source cards reuse real lesson identities and numbers. A source's long name
// is part of the word game; only its physical head or body enters the picture.
function lessonSource(id) {
  const index = LESSONS.findIndex(lesson => lesson.id === id);
  if (index < 0) throw new RangeError(`Unknown source lesson: ${id}`);
  const source = LESSONS[index];
  return { id: source.id, round: index + 1, head: source.head, body: source.body, name: source.answer };
}

const sourceHint = '先念取头那张卡片的完整名字，加一个“头”字，再念取身体那张卡片的完整名字。名字里有几个“头”字，不代表真的有几个头哦。';
const sourceLessons = [
  {
    id: 'eagle-from-rounds-four-six',
    head: 'eagle',
    body: 'owl',
    phase: '来源名字接龙',
    question: '拿第4张的头，装到第6张的身体上，会叫什么？',
    answer: '鹰头猫头鹰头猫头鹰',
    choices: ['鹰头猫头鹰', '鹰头猫头鹰头猫头鹰', '鹰头猫头鹰头鹰头猫'],
    hint: sourceHint,
    explanation: '第四张“鹰头猫”提供头，第六张“鹰头猫头鹰”提供身体。来源名字接龙：鹰头猫、头、鹰头猫头鹰，叫“鹰头猫头鹰头猫头鹰”。图上仍然只有一个头和一个身体。',
    segments: ['鹰头猫', '头', '鹰头猫头鹰'],
    speech: '拿第四张图的头，装到第六张图的身体上。这次，把两张来源卡的完整名字接起来。你会怎么叫它？',
    sources: { head: lessonSource('eagle-headed-cat'), body: lessonSource('eagle-headed-owl') },
  },
  {
    id: 'cat-from-rounds-five-seven',
    head: 'cat',
    body: 'cat',
    phase: '来源名字接龙',
    question: '拿第5张的头，装到第7张的身体上，会叫什么？',
    answer: '猫头猫头鹰头猫头鹰头猫',
    choices: ['猫头猫头鹰头猫头鹰头猫', '猫', '猫头鹰头猫头猫头猫头鹰'],
    hint: sourceHint,
    explanation: '第五张“猫头猫头鹰”提供头，第七张“猫头鹰头猫”提供身体。来源名字接龙：猫头猫头鹰、头、猫头鹰头猫，叫“猫头猫头鹰头猫头鹰头猫”。看起来是一只猫，长名字记的是它的来源。',
    segments: ['猫头猫头鹰', '头', '猫头鹰头猫'],
    speech: '拿第五张图的头，装到第七张图的身体上。再试一次，把两张来源卡的完整名字接起来吧。',
    sources: { head: lessonSource('cat-headed-owl'), body: lessonSource('owl-headed-cat') },
  },
];
for (const lesson of sourceLessons) {
  if (lesson.head !== lesson.sources.head.head || lesson.body !== lesson.sources.body.body) {
    throw new Error(`Source parts do not match the result: ${lesson.id}`);
  }
  if (lesson.answer !== `${lesson.sources.head.name}头${lesson.sources.body.name}` || new Set(lesson.choices).size !== 3) {
    throw new Error(`Invalid source-name choices: ${lesson.id}`);
  }
  LESSONS.push(lesson);
}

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
