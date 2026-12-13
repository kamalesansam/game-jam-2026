// The mark of By a Thread: four upright strokes, paired like the digits of 11:11 and standing for the four people
// on the span, with one red thread woven through them: behind the first and third, in front of the second and fourth.
// The thread makes one slow fall and rise, passes between the dots of the colon, and runs out loose on the right.
// Drawn by us; used in the footer, on the credits sheet and, as an outline, on the pause screen.
// The loading screen in index.html draws the same shapes inline: keep the numbers below and that markup the same.
import { WORDMARK } from './wordmark.js';

const BOX = [66, 64];
const BARS = [10.5, 21.5, 36, 47];   // left edges; each bar is BAR_W wide and runs from y 9 to y 55
const BAR_W = 6.4;
const COLON = { x: 30.15, y: [21.5, 38.9], side: 3.6 };   // between the pairs; left out under 64 px, where it is two specks
const THREAD = 'M3 28 C9 28 12.5 39.5 19.2 39.5 C27 39.5 37 24.5 44.7 24.5 C51 24.5 55 29 63 28';

export function emblem({ size = 32, wire = false, title = 'By a Thread' } = {}) {
  const ink = 'currentColor';
  const bar = (x) => (wire
    ? `<rect x="${x + 0.3}" y="9.3" width="${BAR_W - 0.6}" height="45.4" fill="none" stroke="${ink}" stroke-width="0.6"/>`
    : `<rect x="${x}" y="9" width="${BAR_W}" height="46" fill="${ink}"/>`);
  const colon = wire || size >= 64 ? COLON.y.map((y) => (wire
    ? `<rect x="${COLON.x + 0.5}" y="${y + 0.5}" width="${COLON.side - 1}" height="${COLON.side - 1}" fill="none" stroke="${ink}" stroke-width="0.5"/>`
    : `<rect x="${COLON.x}" y="${y}" width="${COLON.side}" height="${COLON.side}" fill="${ink}"/>`)).join('') : '';
  const thread = `<path d="${THREAD}" fill="none" stroke="var(--accent, #d8392b)" stroke-width="${wire ? 1.3 : 3.4}" stroke-linecap="round"/>`;
  // the drawing order gives the weave: bars two and four, then the thread, then bars one and three over it
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BOX[0]} ${BOX[1]}" width="${size * BOX[0] / BOX[1]}" height="${size}" role="img" aria-label="${title}">
    ${wire ? `<circle cx="33" cy="32" r="30.5" fill="none" stroke="${ink}" stroke-width="0.35" stroke-dasharray="1 2.2"/>` : ''}
    ${bar(BARS[1])}${bar(BARS[3])}${colon}${thread}${bar(BARS[0])}${bar(BARS[2])}
  </svg>`;
  const span = document.createElement('span');
  span.className = 'emblem'; span.innerHTML = svg;
  return span;
}

// The name beside the mark, in the game's own lettering: the letters of the opening's title, set on one line
// (tools/intro/title.py draws them). A picture, so it carries the name for a screen reader.
export function wordmark({ title = 'By a Thread' } = {}) {
  const b = document.createElement('b');
  b.className = 'wordmark'; b.setAttribute('role', 'img'); b.setAttribute('aria-label', title);
  b.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORDMARK.box[0]} ${WORDMARK.box[1]}" aria-hidden="true"><path d="${WORDMARK.d}" fill="currentColor"/></svg>`;
  return b;
}

// small line glyphs for the controls that need one. 24 x 24, drawn here, no icon set.
const G = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  play: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  fresh: '<path d="M12 5v14M5 12h14"/>',
  together: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 20c0-3.5 2.5-6 5.5-6s5.500 2.500 5.500 6M10.500 20c0-3.500 2.500-6 5.500-6s5.500 2.500 5.500 6"/>',
  missions: '<path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/>',
  howto: '<rect x="3" y="7" width="18" height="11"/><path d="M7 11h1M11 11h1M15 11h1M7 14.500h10"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
  credits: '<path d="M5 4h14v16H5zM8 9h8M8 12.500h8M8 16h5"/>',
  resume: '<path d="M7 4v16l13-8z" fill="currentColor"/>',
  restart: '<path d="M5 12a7 7 0 1 0 2.300-5.200M5 4v4.500h4.500"/>',
  quit: '<path d="M14 4H5v16h9M10 12h10M17 8.500l3.500 3.500-3.500 3.500"/>',
  lock: '<rect x="6" y="11" width="12" height="9"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
};
export function glyph(name, size = 24) {
  const s = document.createElement('span');
  s.className = 'glyph'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="miter">${G[name] || ''}</svg>`;
  return s;
}
