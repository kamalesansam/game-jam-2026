// The mark of By a Thread: four upright strokes, read as 11:11 and as the four people on the span,
// with one red thread woven through them, in front of the first and third and behind the second and fourth.
// The thread ends loose on the right. Drawn by us; used in the header, the footer and the pause screen.
const BARS = [13, 23.5, 37.5, 48];
const THREAD = 'M3 41 C9 41 11 25 16.5 25 S23 41 26.5 41 S35 23 40.5 23 S47 39 50.5 39 S56 30 61 29';
const FRAY = 'M61 29 l3 -2.4 M61 29 l3.4 0.4 M61 29 l2.6 2.6';

export function emblem({ size = 32, wire = false, title = 'By a Thread' } = {}) {
  const ink = 'currentColor';
  const bar = (x, extra = '') => (wire
    ? `<rect x="${x}" y="9" width="3.4" height="46" fill="none" stroke="${ink}" stroke-width="0.5" ${extra}/>`
    : `<rect x="${x}" y="9" width="5" height="46" fill="${ink}" ${extra}/>`);
  const dots = wire
    ? `<rect x="31.3" y="24" width="2.6" height="2.6" fill="none" stroke="${ink}" stroke-width="0.5"/><rect x="31.3" y="38" width="2.6" height="2.6" fill="none" stroke="${ink}" stroke-width="0.5"/>`
    : `<rect x="31.200" y="23" width="3.600" height="3.600" fill="${ink}"/><rect x="31.200" y="38" width="3.600" height="3.600" fill="${ink}"/>`;
  const thread = (w) => `<path d="${THREAD}" fill="none" stroke="#d8392b" stroke-width="${w}" stroke-linecap="round"/><path d="${FRAY}" fill="none" stroke="#d8392b" stroke-width="${w * 0.6}" stroke-linecap="round"/>`;
  // order gives the weave: bars 1 and 3, then the thread, then bars 2 and 4 over it
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 66 64" width="${size * 66 / 64}" height="${size}" role="img" aria-label="${title}">
    ${wire ? `<circle cx="33" cy="32" r="30.5" fill="none" stroke="${ink}" stroke-width="0.35" stroke-dasharray="1 2.2"/>` : ''}
    ${bar(BARS[1])}${bar(BARS[3])}${dots}${thread(wire ? 1.1 : 2.8)}${bar(BARS[0])}${bar(BARS[2])}
  </svg>`;
  const span = document.createElement('span');
  span.className = 'emblem'; span.innerHTML = svg;
  return span;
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
