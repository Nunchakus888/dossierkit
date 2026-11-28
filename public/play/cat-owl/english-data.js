// Whole-word listening and letter-name spelling are separate activities.
// IPA follows Cambridge Dictionary's US pronunciation entries.
export const ENGLISH_WORDS = Object.freeze([
  {
    id: 'cat', word: 'cat', meaning: '猫', ipa: '/kæt/',
    letters: ['c', 'a', 't'],
    speech: 'Cat.', spelling: 'C. A. T. Cat.',
    sentence: "It's a cat.", translation: '这是一只猫。',
    soundHint: 'c /k/、a /æ/、t /t/，把三个音轻轻连起来：cat。',
    source: 'https://dictionary.cambridge.org/dictionary/english/cat',
  },
  {
    id: 'owl', word: 'owl', meaning: '猫头鹰', ipa: '/aʊl/',
    letters: ['o', 'w', 'l'],
    speech: 'Owl.', spelling: 'O. W. L. Owl.',
    sentence: "It's an owl.", translation: '这是一只猫头鹰。',
    soundHint: 'ow 一起发 /aʊ/，再接上 l 的 /l/：owl。不要按三个字母的名称来念单词。',
    source: 'https://dictionary.cambridge.org/dictionary/english/owl',
  },
  {
    id: 'eagle', word: 'eagle', meaning: '鹰', ipa: '/ˈiː.ɡəl/',
    letters: ['e', 'a', 'g', 'l', 'e'],
    speech: 'Eagle.', spelling: 'E. A. G. L. E. Eagle.',
    sentence: "It's an eagle.", translation: '这是一只鹰。',
    soundHint: '先整词模仿，再分两小段跟读：ea /iː/ · gle /ɡəl/。第一段读得清楚些，第二段轻一些。',
    source: 'https://dictionary.cambridge.org/dictionary/english/eagle',
  },
]);

export function englishSpeechLines() {
  return ENGLISH_WORDS.flatMap(word => [word.speech, word.spelling, word.sentence]);
}
