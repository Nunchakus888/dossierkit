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
    <path class="owl-short-tail" d="M157 323l3 31q20 13 40 0l3-31z" fill="#97613d"/>
    <path d="M149 342v14m-12 7 12-7 11 7m51-21v14m-11 7 11-7 12 7" fill="none" stroke="#ac7941" stroke-width="7"/>
    <path d="M128 205c-24 22-34 51-32 81 2 41 29 65 84 65s82-24 84-65c2-30-8-59-32-81z" fill="#ba8248"/>
    <path d="M146 218c-22 16-31 40-29 70 2 33 23 50 63 50s61-17 63-50c2-30-7-54-29-70z" fill="#f5dbad" stroke="none"/>
    <path class="owl-folded-wings" d="M123 224c-18 15-25 36-23 59 2 22 11 37 23 43 10-19 16-41 15-61-1-17-6-30-15-41zM237 224c18 15 25 36 23 59-2 22-11 37-23 43-10-19-16-41-15-61 1-17 6-30 15-41z" fill="#946237"/>
    <path d="m110 261 17 8m-17 12 17 8m123-28-17 8m17 12-17 8" fill="none" stroke="#c99a60" stroke-width="4"/>
    <path class="owl-breast-bars" d="M147 250q33 10 66 0m-70 22q37 12 74 0m-71 23q34 11 68 0m-59 22q25 8 50 0" fill="none" stroke="#ab7543" stroke-width="5"/>
    <path class="owl-feathered-feet" d="M135 335q13 7 26 2l2 16-8-3-6 6-6-6-8 3zM225 335q-13 7-26 2l-2 16 8-3 6 6 6-6 8 3z" fill="#edd0a0" stroke-width="3"/>
  `,
  eagle: `
    <path class="eagle-white-tail" d="m158 307-37 30q-5 7 3 12l17 7 11-4 12 9 16 2 16-2 12-9 11 4 17-7q8-5 3-12l-37-30z" fill="#fffdf2"/>
    <path d="m160 324-19 28m31-26-8 31m24-31 8 31m4-33 19 28" fill="none" stroke="#bcc9c5" stroke-width="3.5"/>
    <path class="eagle-spread-wings" d="M142 211c-25 0-49 13-67 32l-26 29c-4 6-1 11 5 9l23-12-19 25c-4 6 0 12 6 9l23-19-14 27c-3 6 2 11 8 7l23-23-8 23c-2 6 5 10 10 4l27-29c12-20 18-52 9-82zM218 211c25 0 49 13 67 32l26 29c4 6 1 11-5 9l-23-12 19 25c4 6 0 12-6 9l-23-19 14 27c3 6-2 11-8 7l-23-23 8 23c2 6-5 10-10 4l-27-29c-12-20-18-52-9-82z" fill="#5e473b"/>
    <path d="M139 220c-24-1-43 11-59 31 24-12 43-13 63-5zM221 220c24-1 43 11 59 31-24-12-43-13-63-5z" fill="#946a4c" stroke="none"/>
    <path class="eagle-wing-feathers" d="m128 244-50 25m53-12-44 27m44-13-27 24m128-51 50 25m-53-12 44 27m-44-13 27 24" fill="none" stroke="#b08a63" stroke-width="4"/>
    <path d="M143 205c-9 25-17 45-14 74 3 30 19 50 51 50s48-20 51-50c3-29-5-49-14-74z" fill="#71503c"/>
    <path d="M158 230c-12 20-14 46-4 66m48-66c12 20 14 46 4 66" fill="none" stroke="#997354" stroke-width="5"/>
    <path d="M153 325v23m54-23v23" fill="none" stroke="#e7aa30" stroke-width="14"/>
    <path class="eagle-talons" d="M153 344c-9 0-19 6-22 14-1 4 2 7 6 5l14-8-2 11c-1 5 5 7 8 3l5-13 11 5c5 2 9-2 5-6-7-7-15-11-25-11zM207 344c9 0 19 6 22 14 1 4-2 7-6 5l-14-8 2 11c1 5-5 7-8 3l-5-13-11 5c-5 2-9-2-5-6 7-7 15-11 25-11z" fill="#f5c34f" stroke-width="4"/>
    <path d="m133 360-4 5m23 1-1 6m25-14 5 5m46-3 4 5m-23 1 1 6m-25-14-5 5" fill="none" stroke-width="3.5"/>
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
    <path d="m105 116-6-40 15 10 3-16 28 29c24-9 46-9 70 0l28-29 3 16 15-10-6 40c15 17 22 38 17 59-7 33-42 55-92 55s-85-22-92-55c-5-21 2-42 17-59z" fill="#ad743f"/>
    <path class="owl-feather-tufts" d="m112 94 13 14m123-14-13 14" fill="none" stroke="#704b30" stroke-width="4"/>
    <g class="owl-face-discs" fill="#ffedc9" stroke="#805635" stroke-width="3.5">
      <ellipse cx="141" cy="157" rx="42" ry="47"/>
      <ellipse cx="219" cy="157" rx="42" ry="47"/>
    </g>
    <circle cx="142" cy="155" r="26" fill="#ecc665" stroke="#644c32" stroke-width="3.5"/>
    <circle cx="218" cy="155" r="26" fill="#ecc665" stroke="#644c32" stroke-width="3.5"/>
    <circle cx="142" cy="155" r="15" fill="${ink}" stroke="none"/>
    <circle cx="218" cy="155" r="15" fill="${ink}" stroke="none"/>
    <circle cx="147" cy="150" r="5" fill="#fff" stroke="none"/>
    <circle cx="223" cy="150" r="5" fill="#fff" stroke="none"/>
    <path class="owl-short-bill" d="M170 186q10-8 20 0c0 9-5 15-10 21-1-7-6-12-10-21z" fill="#c18b3c" stroke-width="3.5"/>
    <path d="m111 193 10 4m118-4-10 4" fill="none" stroke="#d8b783" stroke-width="4"/>
  `,
  eagle: `
    <path d="M102 139c-1-37 30-62 76-62s75 20 82 51c7 31-3 57-20 74l-8 18-16-8-14 18-20-10-18 12-12-19-20 7-6-18c-15-10-23-34-24-63z" fill="#fffef5"/>
    <path d="M115 171c2 15 11 26 23 32l14-6 10 19 19-10 20 10 13-18 16 5c13-9 20-21 23-37-2 23-11 36-23 43l-15-6-13 17-20-10-18 12-12-19-17 7c-10-9-17-24-20-39z" fill="#dbe4df" stroke="none"/>
    <path d="M118 134q18-7 36 2m52 0q18-9 36-2" fill="none" stroke="#b9c9c1" stroke-width="4"/>
    <path class="eagle-almond-eyes" d="M118 150c9-11 26-11 37-1-10 15-27 17-37 1zM205 149c11-10 28-10 37 1-10 16-27 14-37-1z" fill="#edc76c" stroke-width="3.5"/>
    <circle cx="137" cy="151" r="7.5" fill="${ink}" stroke="none"/>
    <circle cx="223" cy="151" r="7.5" fill="${ink}" stroke="none"/>
    <circle cx="139" cy="148" r="2.5" fill="#fff" stroke="none"/>
    <circle cx="225" cy="148" r="2.5" fill="#fff" stroke="none"/>
    <path class="eagle-hooked-bill" d="M161 170c-1-13 19-17 37-10 20 7 28 22 22 39-4 11-13 19-22 22 5-12 2-22-7-28l-22-3c-6-5-9-12-8-20z" fill="#f2bd39" stroke-width="4"/>
    <path d="M166 176c15-7 38-2 47 11" fill="none" stroke="#b37a24" stroke-width="3"/>
    <path d="M168 164q12-5 24 0" fill="none" stroke="#ffe28d" stroke-width="3"/>
    <ellipse cx="175" cy="168" rx="3" ry="2.3" fill="#8b642d" stroke="none"/>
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
