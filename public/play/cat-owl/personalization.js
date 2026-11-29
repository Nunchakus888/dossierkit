// The URL is the source of identity. A plain link always opens the generic game.
export const MAX_PLAYER_NAME_LENGTH = 16;

export function normalizePlayerName(value) {
  if (typeof value !== 'string') return '';
  // Reject hidden controls before trimming so they cannot disguise a different
  // identity. Keep ordinary Unicode names, including combining accent marks.
  if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u.test(value)) return '';
  const name = value.normalize('NFC').replace(/\p{Zs}+/gu, ' ').trim();
  if (!name || [...name].length > MAX_PLAYER_NAME_LENGTH
    || !/^[\p{L}\p{M}\p{N} ·'’\-]+$/u.test(name)
    || !/[\p{L}\p{N}]/u.test(name)) return '';
  return name;
}

function profileFromValues(nameValue, spokenValue, voiceValue) {
  const name = normalizePlayerName(nameValue);
  return Object.freeze({
    name,
    spokenName: name ? normalizePlayerName(spokenValue) || name : '',
    voiceMode: name && voiceValue === 'personal' ? 'personal' : 'natural',
  });
}

export function readPersonalization(search = '') {
  const params = new URLSearchParams(typeof search === 'string' ? search : '');
  return profileFromValues(params.get('name'), params.get('say'), params.get('voice'));
}

export function buildPersonalizationURL(url, { name = '', spokenName = '', voiceMode = 'natural' } = {}) {
  const result = new URL(url);
  if (!['http:', 'https:'].includes(result.protocol)) throw new TypeError('A game link must use HTTP or HTTPS.');
  const profile = profileFromValues(name, spokenName, voiceMode);
  // set() also removes duplicate keys so copied links have one clear identity.
  if (profile.name) result.searchParams.set('name', profile.name);
  else result.searchParams.delete('name');
  if (profile.name && profile.spokenName !== profile.name) result.searchParams.set('say', profile.spokenName);
  else result.searchParams.delete('say');
  if (profile.voiceMode === 'personal') result.searchParams.set('voice', 'personal');
  else result.searchParams.delete('voice');
  return result.href;
}

export function personalizationCopy(profile = {}) {
  const name = normalizePlayerName(profile.name);
  return Object.freeze({
    title: name ? `${name}猜猜猜` : '动物猜猜猜',
    subtitle: name ? `${name}的专属小游戏` : '看图猜名字，一起玩魔法',
    eyebrow: name ? `给好奇的${name}` : '给每一个好奇的小朋友',
    greeting: name ? `${name}，准备好了吗？` : '准备好了吗？',
    address: name ? `${name}，` : '',
  });
}
