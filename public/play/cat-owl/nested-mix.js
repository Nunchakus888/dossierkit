import { ANIMALS } from './game-data.js?v=4';

export const MAX_NESTING = 5;
export const MAX_NAME_LENGTH = 33;

const IDS = Object.freeze(Object.keys(ANIMALS));
const trusted = new WeakSet();
const keep = node => { Object.freeze(node); trusted.add(node); return node; };
const basics = Object.fromEntries(IDS.map(animal => [animal, keep({
  kind: 'animal', animal, head: animal, body: animal,
  name: ANIMALS[animal].name, depth: 0, key: `animal:${animal}`,
})]));

export function baseAnimal(id) {
  if (!Object.prototype.hasOwnProperty.call(basics, id)) throw new RangeError(`Unknown animal: ${String(id)}`);
  return basics[id];
}

function issueFor(headSource, bodySource) {
  if (1 + Math.max(headSource.depth, bodySource.depth) > MAX_NESTING) return 'depth';
  if (headSource.name.length + 1 + bodySource.name.length > MAX_NAME_LENGTH) return 'length';
  return null;
}

function mixedNode(headSource, bodySource) {
  return keep({
    kind: 'mix', headSource, bodySource,
    head: headSource.head, body: bodySource.body,
    name: `${headSource.name}头${bodySource.name}`,
    depth: 1 + Math.max(headSource.depth, bodySource.depth),
    key: `mix(${headSource.key},${bodySource.key})`,
  });
}

function limitError(issue) {
  const error = new RangeError(issue === 'depth'
    ? `A composition may contain at most ${MAX_NESTING} nested layers.`
    : `A composition name may contain at most ${MAX_NAME_LENGTH} characters.`);
  error.code = issue;
  return error;
}

// Accept immutable model nodes and structurally valid copies, but never trust
// a supplied name/depth/head/body over the actual source tree.
function checkedNode(node, ancestors = new Set()) {
  if (!node || typeof node !== 'object') throw new TypeError('An animal or composition node is required.');
  if (trusted.has(node)) return node;
  if (ancestors.has(node)) throw new TypeError('A composition cannot contain a cycle.');
  ancestors.add(node);
  try {
    let canonical;
    if (node.kind === 'animal') canonical = baseAnimal(node.animal);
    else if (node.kind === 'mix') {
      const head = checkedNode(node.headSource, ancestors);
      const body = checkedNode(node.bodySource, ancestors);
      const issue = issueFor(head, body);
      if (issue) throw limitError(issue);
      canonical = mixedNode(head, body);
    } else throw new TypeError('Unknown composition node kind.');
    for (const field of ['head', 'body', 'name', 'depth', 'key']) {
      if (node[field] !== undefined && node[field] !== canonical[field]) {
        throw new TypeError(`Composition ${field} does not match its source tree.`);
      }
    }
    const metadata = {};
    if (typeof node.label === 'string') metadata.label = node.label;
    if (Number.isInteger(node.round) && node.round > 0) metadata.round = node.round;
    return Object.keys(metadata).length ? keep({ ...canonical, ...metadata }) : canonical;
  } finally { ancestors.delete(node); }
}

export function compositionIssue(headSource, bodySource) {
  return issueFor(checkedNode(headSource), checkedNode(bodySource));
}

export function compose(headSource, bodySource) {
  const head = checkedNode(headSource);
  const body = checkedNode(bodySource);
  const issue = issueFor(head, body);
  if (issue) throw limitError(issue);
  return mixedNode(head, body);
}

function unit(rng) {
  const value = rng();
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError('rng() must return a finite number in [0, 1).');
  }
  return value;
}
function pick(items, rng) { return items[Math.floor(unit(rng) * items.length)]; }
function shuffle(items, rng) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(unit(rng) * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

// A chain of d joins with one-character animal names needs 2d + 1 characters.
const minimumNameLength = depth => 2 * depth + 1;
function buildRandom(depth, budget, rng) {
  if (depth === 0) return pick(IDS.map(baseAnimal).filter(node => node.name.length <= budget), rng);
  const deepOnHead = unit(rng) < 0.5;
  const shallowDepths = Array.from({ length: depth }, (_, index) => index)
    .filter(other => minimumNameLength(depth - 1) + 1 + minimumNameLength(other) <= budget);
  const otherDepth = pick(shallowDepths, rng);
  const headDepth = deepOnHead ? depth - 1 : otherDepth;
  const bodyDepth = deepOnHead ? otherDepth : depth - 1;
  const minimumHead = minimumNameLength(headDepth);
  const slack = budget - 1 - minimumHead - minimumNameLength(bodyDepth);
  const headBudget = minimumHead + Math.floor(unit(rng) * (slack + 1));
  return compose(buildRandom(headDepth, headBudget, rng), buildRandom(bodyDepth, budget - 1 - headBudget, rng));
}

/** What the result and its two immediate source cards actually show. */
export function visibleSignature(node) {
  const value = checkedNode(node);
  const visible = [value.name, value.head, value.body];
  if (value.kind === 'mix') {
    for (const source of [value.headSource, value.bodySource]) visible.push(source.name, source.head, source.body);
  }
  return JSON.stringify(visible);
}

function replaceFirstAnimal(node) {
  // The replacement is always the same length or shorter. It changes the
  // result's head and complete name without changing depth or exceeding budget.
  if (node.kind === 'animal') return baseAnimal(node.animal === 'cat' ? 'eagle' : 'cat');
  return compose(replaceFirstAnimal(node.headSource), node.bodySource);
}

export function randomComposition(depth, { rng = Math.random, previousKey, previousTree } = {}) {
  if (!Number.isInteger(depth) || depth < 1 || depth > MAX_NESTING) throw limitError('depth');
  if (typeof rng !== 'function') throw new TypeError('rng must be a function.');
  const previousVisible = previousTree ? visibleSignature(previousTree) : null;
  const repeated = node => previousVisible !== null
    ? visibleSignature(node) === previousVisible : typeof previousKey === 'string' && node.key === previousKey;
  let candidate;
  for (let attempt = 0; attempt < 16; attempt++) {
    candidate = buildRandom(depth, MAX_NAME_LENGTH, rng);
    if (!repeated(candidate)) return candidate;
  }
  return replaceFirstAnimal(candidate);
}

export function nestedChoices(node, { rng = Math.random } = {}) {
  const tree = checkedNode(node);
  if (tree.kind !== 'mix') throw new TypeError('Answer choices require a composed animal.');
  const { headSource, bodySource } = tree;
  const physicalName = tree.head === tree.body ? ANIMALS[tree.head].name
    : `${ANIMALS[tree.head].name}头${ANIMALS[tree.body].name}`;
  const candidates = [
    tree.name,
    `${bodySource.name}头${headSource.name}`,
    physicalName,
    `${ANIMALS[headSource.head].name}头${bodySource.name}`,
    `${headSource.name}头${ANIMALS[bodySource.body].name}`,
    headSource.name, bodySource.name,
    ...IDS.map(id => ANIMALS[id].name),
  ];
  // The answer is a flat complete name, not a unique parenthesis parse. Distinct
  // source trees can spell the same name; such duplicates are never choices.
  const unique = [...new Set(candidates)].filter(name => name.length <= MAX_NAME_LENGTH);
  return Object.freeze(shuffle(unique.slice(0, 3), rng));
}

const STARTERS = Object.freeze([
  ...IDS.map((id, index) => keep({ ...baseAnimal(id), label: ANIMALS[id].name, round: index + 1 })),
  ...[
    ['eagle', 'cat', 4], ['cat', 'owl', 5], ['eagle', 'owl', 6],
    ['owl', 'cat', 7], ['owl', 'eagle', 8], ['owl', 'owl', 9],
  ].map(([head, body, round]) => {
    const node = compose(baseAnimal(head), baseAnimal(body));
    return keep({ ...node, label: `第${round}张 · ${node.name}`, round });
  }),
]);

export function starterSources() { return STARTERS; }
