/**
 * Original, composable storybook animals for the cat / owl word game.
 * Each head meets each body at the same neck anchor (180, 214).
 * No fonts, images, filters, defs or SVG IDs are required.
 */

export const ANIMAL_NAMES = Object.freeze({ cat: '猫', owl: '猫头鹰', eagle: '鹰' });

const ink = '#293f45';

const bodies = {
  cat: `
    <path d="M234 314c29 5 43-9 45-29 2-18-13-29-11-45 2-16 15-23 23-17 10 7 4 17 3 24-1 8 10 20 11 37 2 32-21 58-56 54" fill="#85c5bc"/>
    <path d="M137 205c-15 20-19 52-26 80-5 20-4 44 8 60l17 9h88l20-18c10-31-8-71-18-102l-12-29z" fill="#9fd5cd"/>
    <path d="M137 243c-6 24-8 53-3 72 5 20 16 31 42 31 29 0 43-14 45-37 2-22-7-47-17-66" fill="#d7eee3" stroke="none"/>
    <path d="M119 322l-6 29c-3 10 4 16 17 16h15c9 0 13-8 10-17l-5-24M210 326l-5 24c-3 9 1 17 10 17h15c13 0 20-6 17-16l-6-29" fill="#8ecac1"/>
    <path d="M145 282c-6 20-4 48-9 69-2 10 4 18 15 18h9c11 0 16-6 16-15v-46M214 282c6 20 4 48 9 69 2 10-4 18-15 18h-9c-11 0-16-6-16-15v-46" fill="#a5d9d0"/>
    <path d="M148 356v8m13-8v9m38-9v9m13-9v8" stroke-width="3"/>
    <path d="m118 273 14 5m-18 12 15 5m110-22-13 5m17 13-14 4" stroke="#65a99f" stroke-width="6"/>
    <path d="m283 267 16-3m-17 21 20 1" stroke="#65a99f" stroke-width="6"/>
  `,
  owl: `
    <path d="M148 332v26m-9 10 9-10 10 10m-10-10-15 1m80-27v26m-9 10 9-10 10 10m-10-10 16 1" fill="none" stroke="#b77837" stroke-width="9"/>
    <path d="M128 205c-26 27-35 65-30 94 5 33 29 52 82 52s77-19 82-52c5-29-4-67-30-94z" fill="#b98654"/>
    <path d="M148 218c-23 13-31 37-30 67 1 35 20 52 62 52s61-17 62-52c1-30-7-54-30-67" fill="#f1d4a4" stroke="none"/>
    <path d="M126 219c-16 13-26 32-27 56-1 25 9 43 21 47 8-17 12-37 12-56 0-16-2-32-6-47zM234 219c16 13 26 32 27 56 1 25-9 43-21 47-8-17-12-37-12-56 0-16 2-32 6-47z" fill="#94623e"/>
    <path d="m110 265 16 8m-15 11 14 8m124-27-16 8m15 11-14 8" stroke="#c69661" stroke-width="4"/>
    <path d="m151 251 7 8 7-8m30 0 7 8 7-8m-65 23 7 8 7-8m16 0 7 8 7-8m16 0 7 8 7-8m-65 23 7 8 7-8m30 0 7 8 7-8m-29 23 7 8 7-8" fill="none" stroke="#ba8651" stroke-width="3.5"/>
  `,
  eagle: `
    <path d="m156 308-14 38 21-5 17 12 17-12 21 5-14-38" fill="#f5eddc"/>
    <path d="M141 204c-13 23-24 51-22 80 2 32 22 52 61 52s59-20 61-52c2-29-9-57-22-80z" fill="#8a6551"/>
    <path d="M151 228c-13 15-17 34-16 52 2 28 16 42 45 42s43-14 45-42c1-18-3-37-16-52" fill="#ba8c69" stroke="none"/>
    <path d="M132 220c-26 14-39 46-39 81 0 12 7 26 16 31l7-22 8 13 5-26 8 9c5-29 8-57-5-86zM228 220c26 14 39 46 39 81 0 12-7 26-16 31l-7-22-8 13-5-26-8 9c-5-29-8-57 5-86z" fill="#6e5145"/>
    <path d="M117 250c-6 13-9 30-9 43m16-29c-3 9-5 19-6 27m125-41c6 13 9 30 9 43m-16-29c3 9 5 19 6 27" fill="none" stroke="#a17b60" stroke-width="4"/>
    <path d="M153 326v22m54-22v22" fill="none" stroke="#eab64c" stroke-width="14"/>
    <path d="M153 344c-9 0-19 6-22 14-1 4 2 7 6 5l14-8-2 11c-1 5 5 7 8 3l5-13 11 5c5 2 9-2 5-6-7-7-15-11-25-11zM207 344c9 0 19 6 22 14 1 4-2 7-6 5l-14-8 2 11c1 5-5 7-8 3l-5-13-11 5c-5 2-9-2-5-6 7-7 15-11 25-11z" fill="#f5c34f" stroke-width="4"/>
    <path d="m157 270 7 7m17-9 6 7m15-5 6 6m-47 21 6 7m21-3 6 7" stroke="#d9b48b" stroke-width="4"/>
  `,
};

const heads = {
  cat: `
    <path d="M105 124 99 70c-1-8 5-10 11-6l43 35c17-5 38-5 54 0l43-35c6-4 12-2 11 6l-6 54c12 15 18 32 16 51-3 33-36 53-91 53s-88-20-91-53c-2-19 4-36 16-51z" fill="#a5d9d0"/>
    <path d="m111 83 5 36 24-13zM249 83l-5 36-24-13z" fill="#efa6a0" stroke="none"/>
    <path d="m165 106 3 16m12-18v20m15-18-3 16" fill="none" stroke="#6caea4" stroke-width="5"/>
    <path d="M117 156c9-12 24-12 33 0-9 13-24 13-33 0zM210 156c9-12 24-12 33 0-9 13-24 13-33 0z" fill="#fffcf0" stroke-width="3.5"/>
    <ellipse cx="135" cy="156" rx="6.5" ry="10" fill="${ink}" stroke="none"/>
    <ellipse cx="225" cy="156" rx="6.5" ry="10" fill="${ink}" stroke="none"/>
    <circle cx="137" cy="153" r="2.4" fill="#fff" stroke="none"/>
    <circle cx="227" cy="153" r="2.4" fill="#fff" stroke="none"/>
    <ellipse cx="117" cy="181" rx="15" ry="8" fill="#eca8a0" opacity=".8" stroke="none"/>
    <ellipse cx="243" cy="181" rx="15" ry="8" fill="#eca8a0" opacity=".8" stroke="none"/>
    <path d="M143 184c3-11 18-17 37-12 19-5 34 1 37 12 4 16-12 27-37 27s-41-11-37-27z" fill="#e2f1e7" stroke="none"/>
    <path d="M172 176q8-6 16 0l-8 8z" fill="#d58d86" stroke-width="3"/>
    <path d="M180 184v6m0 0c-4 8-12 9-17 2m17-2c4 8 12 9 17 2" fill="none" stroke-width="3"/>
    <path d="m114 179-30-5m30 14-31 4m163-13 30-5m-30 14 31 4" fill="none" stroke-width="3"/>
  `,
  owl: `
    <path d="m106 113-8-47 46 31c23-8 49-8 72 0l46-31-8 47c15 16 23 36 20 57-4 35-40 59-94 59s-90-24-94-59c-3-21 5-41 20-57z" fill="#b98654"/>
    <path d="m110 85 6 29 20-10zM250 85l-6 29-20-10z" fill="#e7c28e" stroke="none"/>
    <path d="M180 122c-14-19-48-23-67-4-19 18-17 55 2 73 18 17 44 17 65 28 21-11 47-11 65-28 19-18 21-55 2-73-19-19-53-15-67 4z" fill="#f6e2bc" stroke="none"/>
    <circle cx="143" cy="152" r="29" fill="#fffaf0" stroke="#8f643f" stroke-width="3"/>
    <circle cx="217" cy="152" r="29" fill="#fffaf0" stroke="#8f643f" stroke-width="3"/>
    <circle cx="146" cy="154" r="14" fill="${ink}" stroke="none"/>
    <circle cx="214" cy="154" r="14" fill="${ink}" stroke="none"/>
    <circle cx="150" cy="150" r="4.5" fill="#fff" stroke="none"/>
    <circle cx="218" cy="150" r="4.5" fill="#fff" stroke="none"/>
    <path d="M169 178q11-10 22 0l-11 19z" fill="#edba52" stroke-width="3.5"/>
    <ellipse cx="117" cy="187" rx="12" ry="6" fill="#df9d7d" opacity=".85" stroke="none"/>
    <ellipse cx="243" cy="187" rx="12" ry="6" fill="#df9d7d" opacity=".85" stroke="none"/>
    <path d="m154 111 6 5m20-10v8m20-3-6 5" stroke="#8e5c37" stroke-width="3"/>
  `,
  eagle: `
    <path d="M100 138c1-21 14-39 33-48l-2-15 27 9 20-14 11 15c36-2 66 15 73 44 9 35-2 62-18 77l-14-6-5 20-20-7-10 17-15-12-15 12-10-17-20 7-5-20-14 6c-14-15-21-39-16-68z" fill="#fffaf0"/>
    <path d="M111 152c-3 22 5 36 17 45l13-9 5 17 16-7 18 13 18-13 16 7 5-17 13 9c12-9 20-23 17-45" fill="#e9e9d9" stroke="none" opacity=".7"/>
    <path d="M119 139q15-10 29-1m64 0q14-9 29 1" fill="none" stroke="#c7cbbb" stroke-width="5"/>
    <ellipse cx="140" cy="155" rx="10" ry="13" fill="${ink}" stroke="none"/>
    <ellipse cx="220" cy="155" rx="10" ry="13" fill="${ink}" stroke="none"/>
    <circle cx="143" cy="151" r="3.5" fill="#fff" stroke="none"/>
    <circle cx="223" cy="151" r="3.5" fill="#fff" stroke="none"/>
    <ellipse cx="120" cy="180" rx="13" ry="6" fill="#efb1a0" opacity=".7" stroke="none"/>
    <ellipse cx="240" cy="180" rx="13" ry="6" fill="#efb1a0" opacity=".7" stroke="none"/>
    <path d="M163 177c0-15 34-15 34 0 0 10-7 18-17 25-1-8-7-11-17-13z" fill="#f3c351" stroke-width="3.5"/>
    <path d="M164 181q15-4 28 3" fill="none" stroke="#c88d37" stroke-width="2.5"/>
    <circle cx="176" cy="174" r="2" fill="#956b32" stroke="none"/>
  `,
};

function escapeAttribute(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * @param {'cat'|'owl'|'eagle'} head
 * @param {'cat'|'owl'|'eagle'} body
 * @param {{className?:string,label?:string,decorated?:boolean,headOnly?:boolean}} options
 * @returns {string} Accessible, independent inline SVG markup.
 */
export function animalSVG(head = 'cat', body = 'cat', options = {}) {
  head = Object.prototype.hasOwnProperty.call(heads, head) ? head : 'cat';
  body = Object.prototype.hasOwnProperty.call(bodies, body) ? body : 'cat';
  const { className = '', decorated = false, headOnly = false } = options || {};
  const label = options?.label ?? (headOnly ? `${ANIMAL_NAMES[head]}的头` : head === body ? ANIMAL_NAMES[head] : `${ANIMAL_NAMES[head]}的头，${ANIMAL_NAMES[body]}的身体`);
  const backdrop = decorated ? `
    <ellipse cx="180" cy="216" rx="151" ry="153" fill="#e6f2eb"/>
    <circle cx="58" cy="121" r="8" fill="#f2c459"/>
    <circle cx="294" cy="283" r="6" fill="#f0aa96"/>
    <path d="m290 101 3 8 9 3-9 3-3 8-3-8-9-3 9-3z" fill="#f2c459"/>
    <path d="m57 277 2 6 7 2-7 2-2 6-2-6-7-2 7-2z" fill="#a4cfc1"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 400" width="360" height="400" class="animal-svg ${escapeAttribute(className)}" role="img" aria-label="${escapeAttribute(label)}" data-head="${head}" data-body="${body}" focusable="false">
    <title>${escapeAttribute(label)}</title>
    ${backdrop}
    ${headOnly ? '' : '<ellipse cx="181" cy="374" rx="92" ry="10" fill="#263e43" opacity=".075"/>'}
    <g stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
      ${headOnly ? '' : `<g class="animal-body" data-part="body">${bodies[body]}</g>`}
      ${headOnly ? '<g transform="translate(0 55)">' : ''}<g class="animal-head" data-part="head">${heads[head]}</g>${headOnly ? '</g>' : ''}
    </g>
  </svg>`;
}

export default animalSVG;
