import { ANIMALS, LESSONS } from './game-data.js?v=4';
import { MAX_NESTING, MAX_NAME_LENGTH } from './nested-mix.js?v=6';

export const ROOT_WORDS = Object.freeze(['猫', '猫头鹰', '鹰', '头']);
const roots = new Set(ROOT_WORDS);
const trustedBuilders = new WeakSet();
const SINGLE_CHARACTER_MAX_DEPTH = 2;

function checkedRoots(tokens, answer) {
  if (!Array.isArray(tokens) || !tokens.length || tokens.length > MAX_NAME_LENGTH
    || Array.from(tokens).some(word => !roots.has(word))) throw new TypeError('A word bank needs known, nonempty root words.');
  if (tokens.join('').length > MAX_NAME_LENGTH) throw new RangeError('The composed name is too long.');
  if (answer !== undefined && tokens.join('') !== answer) throw new TypeError('Root words do not match the complete name.');
  return tokens;
}

// Choose once for the whole question, after tracing its unmodified source roots.
// Splitting a shallow subtree early would lose its owl word in a deeper puzzle.
function tilesAtDepth(tokens, depth) {
  return Object.freeze(depth <= SINGLE_CHARACTER_MAX_DEPTH ? Array.from(tokens.join('')) : tokens);
}

/** Follow the actual sources before choosing single-character or whole-word tiles. */
export function lessonRoots(lesson, lessons = LESSONS) {
  if (!Array.isArray(lessons)) throw new TypeError('A lesson list is required.');
  const byId = new Map();
  for (const item of lessons) {
    if (!item || typeof item.id !== 'string' || byId.has(item.id)) throw new TypeError('Lessons need unique identities.');
    byId.set(item.id, item);
  }
  const ancestors = new Set();
  function visit(item, level = 0) {
    if (!item || typeof item !== 'object' || typeof item.answer !== 'string') throw new TypeError('A lesson needs a complete answer.');
    if (ancestors.has(item)) throw new TypeError('Lesson sources cannot contain a cycle.');
    if (level > MAX_NESTING) throw new RangeError('Lesson sources exceed the nesting limit.');
    ancestors.add(item);
    try {
      let tokens, depth;
      if (item.sources) {
        const from = part => {
          const source = item.sources[part];
          const original = source && byId.get(source.id);
          if (!original || source.name !== original.answer) throw new TypeError('A source must identify the original lesson and name.');
          return visit(original, level + 1);
        };
        const head = from('head'), body = from('body');
        tokens = [...head.tokens, '头', ...body.tokens];
        depth = 1 + Math.max(head.depth, body.depth);
      } else {
        tokens = Array.isArray(item.segments) ? [...item.segments] : null;
        depth = tokens?.length === 1 ? 0 : 1;
      }
      checkedRoots(tokens, item.answer);
      if (depth > MAX_NESTING) throw new RangeError('Lesson sources exceed the nesting limit.');
      return { tokens, depth };
    } finally { ancestors.delete(item); }
  }
  const result = visit(lesson);
  return tilesAtDepth(result.tokens, result.depth);
}

/** Beyond two layers, retain owl leaves without merging cat/eagle source joins. */
export function nestedRoots(tree) {
  const ancestors = new Set();
  function visit(node, level = 0) {
    if (!node || typeof node !== 'object') throw new TypeError('A source tree is required.');
    if (ancestors.has(node)) throw new TypeError('A source tree cannot contain a cycle.');
    if (level > MAX_NESTING) throw new RangeError('The source tree exceeds the nesting limit.');
    ancestors.add(node);
    try {
      let result;
      if (node.kind === 'animal') {
        if (!Object.prototype.hasOwnProperty.call(ANIMALS, node.animal)) throw new TypeError('Unknown animal root.');
        result = { tokens: [ANIMALS[node.animal].name], depth: 0, head: node.animal, body: node.animal };
      } else if (node.kind === 'mix') {
        const head = visit(node.headSource, level + 1);
        const body = visit(node.bodySource, level + 1);
        result = { tokens: [...head.tokens, '头', ...body.tokens], depth: 1 + Math.max(head.depth, body.depth), head: head.head, body: body.body };
      } else throw new TypeError('Unknown source tree kind.');
      checkedRoots(result.tokens, node.name);
      if (typeof node.name !== 'string') throw new TypeError('A source tree needs a complete name.');
      for (const field of ['depth', 'head', 'body']) {
        if (node[field] !== undefined && node[field] !== result[field]) throw new TypeError('Source metadata does not match its tree.');
      }
      return result;
    } finally { ancestors.delete(node); }
  }
  const result = visit(tree);
  return tilesAtDepth(result.tokens, result.depth);
}

function keep(bank, selected) {
  const immutableBank = Object.isFrozen(bank) && bank.every(Object.isFrozen) ? bank
    : Object.freeze(bank.map(word => Object.freeze({ id: word.id, text: word.text })));
  const value = Object.freeze({ bank: immutableBank, selected: Object.freeze(selected) });
  trustedBuilders.add(value);
  return value;
}

export function createWordBuilder(tokens, { rng = Math.random } = {}) {
  checkedRoots(tokens);
  if (typeof rng !== 'function') throw new TypeError('rng must be a function.');
  const shuffled = [...tokens];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const value = rng();
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('rng must return a finite number in [0, 1).');
    const other = Math.floor(value * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  if (shuffled.join('') === tokens.join('')) {
    const first = shuffled.findIndex((word, index) => index + 1 < shuffled.length && word !== shuffled[index + 1]);
    if (first >= 0) [shuffled[first], shuffled[first + 1]] = [shuffled[first + 1], shuffled[first]];
  }
  // IDs identify occurrences in the shuffled bank, never the solution's order.
  const bank = Object.freeze(shuffled.map((text, index) => Object.freeze({ id: `w${index}`, text })));
  return keep(bank, []);
}

function isBuilder(builder) {
  if (!builder || typeof builder !== 'object') return false;
  if (trustedBuilders.has(builder)) return true;
  const { bank, selected } = builder;
  if (!Array.isArray(bank) || !Array.isArray(selected) || !bank.length || bank.length > MAX_NAME_LENGTH
    || selected.length > bank.length || new Set(selected).size !== selected.length) return false;
  if (Array.from(bank).some((word, index) => !word || word.id !== `w${index}` || !roots.has(word.text))) return false;
  if (bank.map(word => word.text).join('').length > MAX_NAME_LENGTH) return false;
  return Array.from(selected).every(id => bank.some(word => word.id === id));
}

export function placeWord(builder, id, at = builder?.selected?.length ?? 0) {
  if (!isBuilder(builder) || builder.selected.includes(id) || !builder.bank.some(word => word.id === id)
    || !Number.isInteger(at) || at < 0 || at > builder.selected.length) return builder;
  const selected = [...builder.selected];
  selected.splice(at, 0, id);
  return keep(builder.bank, selected);
}

export function removeWord(builder, id) {
  if (!isBuilder(builder) || !builder.selected.includes(id)) return builder;
  return keep(builder.bank, builder.selected.filter(value => value !== id));
}

export function moveWord(builder, id, delta) {
  if (!isBuilder(builder) || !Number.isInteger(delta) || delta === 0) return builder;
  const from = builder.selected.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= builder.selected.length) return builder;
  const selected = [...builder.selected];
  selected.splice(to, 0, selected.splice(from, 1)[0]);
  return keep(builder.bank, selected);
}

export function clearWords(builder) {
  return isBuilder(builder) && builder.selected.length ? keep(builder.bank, []) : builder;
}

export function assembledName(builder) {
  if (!isBuilder(builder)) return '';
  return builder.selected.map(id => builder.bank.find(word => word.id === id).text).join('');
}

export function canSubmit(builder) {
  return isBuilder(builder) && builder.selected.length === builder.bank.length;
}

export function isWordAnswer(builder, answer) {
  return typeof answer === 'string' && canSubmit(builder) && assembledName(builder) === answer;
}
