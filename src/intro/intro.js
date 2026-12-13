/*
  intro.js: a title sequence for a web page, drawn on one canvas. No dependencies.

  What it plays, in order:
    trace   the outline of the wordmark draws itself, one letter after another
    light   light comes up behind the letters and they fill
    open    the letters turn into windows
    dive    the view flies through one letter
    worlds  (only with pictures) it flies on through each picture and comes to rest
    card    (only if asked for) it rushes back out through the letters of a second title,
            which close and light, with a line under them
    exit    with no pictures the letter it flew through becomes the page itself;
            with pictures the sheet lifts off the page

  Why one canvas and not a stack of elements. The sheet with the letters cut through it grows
  to many times its size as the view passes through. A browser keeps a large scaled element in
  tiles and can show a tile late, which reads as a hole in the picture, and it does so on some
  machines and not on others. A canvas is drawn whole on every frame, so nothing can go
  missing, and nothing larger than the screen is ever kept.

  The rules it keeps, so that it runs on a weak device as on a strong one:
    - One clock. Every position is worked out from the time, never stepped, so it lasts as
      long at 30 frames a second as at 120. A stall holds the clock back; it never jumps.
    - Nothing costly happens on every frame: no blur, no filter, no shadow. Glows are made by
      drawing small and scaling up. The outline is added to a kept drawing a little at a time.
    - Pictures are fetched only when it plays, opened before they are needed, and drawn once,
      faintly, before the flight, which is when a browser hands them to the graphics chip.
    - If frames come late the canvas is drawn coarser, never slower.
    - It can always be left: Skip, Escape, or anything going wrong ends it and gives the page
      back exactly as it was.

  The page calls mount(plan) and nothing else. See start.js.
*/

/** What a plan may say. Anything left out takes the value here. */
export const defaults = {
  wordmark: {
    text: '', // the name. "\n" starts a second line
    family: '', // a CSS font-family list. Left empty, the family of the page's own <h1>
    weight: 0, // left at 0, the weight of the page's own <h1>
    style: 'normal',
    tracking: 0, // in em
    leading: 1, // line pitch in em, for a wordmark on two lines
    split: 'auto', // 'letters', 'words' or 'none': the pieces that are traced one after another
    paths: null, // instead of text: SVG path data, one string for each piece of a logo, or { d, rule, fill, lit }
    viewBox: null, // [x, y, width, height] those paths are drawn in
    door: null, // with paths and a numbered `through`: [x, y] in those units, the point of that piece the view goes through.
    // Left out, it is the middle of the piece's widest part. Given as the middle of the viewBox, the name never slides: it only grows.
  },
  line: null, // a short line under the wordmark: { text, family, weight, size }
  through: 'auto', // which piece the view flies through, counted from 0, or 'auto'
  // Left out, each colour is read from the stylesheet (intro.css), so the cover that stands
  // before the script and the sheet the script draws can never disagree.
  colours: {
    ground: undefined, // the sheet. From --intro-ground
    line: undefined, // the outline. From --intro-ink
    fill: undefined, // what the letters fill with. From --intro-ink. Two or more colours blend from top to bottom
    glow: undefined, // the light round the outline and behind the letters. From --intro-glow. null for none
  },
  worlds: [], // pictures to fly through, nearest first
  card: null, // after the worlds, come back out through a second title: { text, line, family, weight }, or a logo: { text, paths, viewBox, through }
  // A card may light once it has closed: { glow: a colour, lit: a colour }. The light passes down it, each piece takes the
  // `lit` colour (or its own, { d, lit }), a halo of the `glow` colour flares round it and dies away. This works on any ground.
  exit: 'auto', // 'through' (onto the page), 'lift' or 'fade'. 'auto' picks by whether there are worlds
  time: {
    settle: 0.3, // dark, before the first line
    each: 1.5, // one letter's outline
    apart: 0.12, // each letter starts this long after the one before
    spread: 1.2, // but the last never starts later than this after the first
    light: 0.8, // the light coming up
    fill: 0.6, // the letters filling
    hold: 0.7, // the lit wordmark standing still
    open: 0.8, // the letters turning to windows
    dive: 1.5, // from setting off to passing through the letter
    world: 1.6, // from one world to the next
    rest: 1.1, // standing in the last world
    rush: 0.7, // the pull back out to the end card
    card: 1.4, // the lit end card standing still
    lift: 0.8, // the sheet leaving
  },
  fit: { wide: 0.56, tall: 0.82, high: 0.34 }, // how much of the screen the wordmark may take
  patience: 4, // seconds the lit wordmark waits for pictures before going on without them
  label: '', // the sheet's name for a screen reader. Defaults to the wordmark
  skip: 'Skip',
  returnFocus: 'main, [role="main"]', // where the keyboard lands when it is over
};

const root = document.documentElement;

/* ------------------------------------------------------------------------------------------ */
/* Small sums. */

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** From 0 to 1 over `over` seconds, starting at `from`. */
const ramp = (t, from, over) => (over <= 0 ? (t >= from ? 1 : 0) : clamp01((t - from) / over));
const easeOut = (p) => 1 - (1 - p) ** 3;
const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** A hand's pace: up to speed over the first part of the way, even, then down to rest. */
function pace(p, r = 0.16) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const top = 1 / (1 - r);
  if (p < r) return (top * p * p) / (2 * r);
  if (p > 1 - r) return 1 - (top * (1 - p) ** 2) / (2 * r);
  return top * (p - r / 2);
}

function merge(base, over) {
  const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const out = { ...base };
  for (const key of Object.keys(over || {})) out[key] = plain(base[key]) && plain(over[key]) ? merge(base[key], over[key]) : over[key];
  return out;
}

function makeCanvas(w, h, options) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d', options)];
}

/** Whether a CSS colour is dark, read back from a canvas so any notation works. */
function isDark(colour) {
  const [, x] = makeCanvas(1, 1, { willReadFrequently: true });
  x.fillStyle = colour;
  x.fillRect(0, 0, 1, 1);
  const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/* ------------------------------------------------------------------------------------------ */
/* The sheet: what is done to the page while the intro is over it, and how it is undone. */

/**
  Play the intro over the page. Resolves with how it ended: 'played', 'skipped', 'failed',
  'late' (the page was already showing, so it was not played over it) or 'absent'.
  The same word is sent with an "intro:end" event on the document, with the frame counts.
*/
export function mount(userPlan = {}) {
  if (root.dataset.intro !== 'play') return Promise.resolve('absent');
  const plan = merge(defaults, userPlan);
  settle(plan);

  return new Promise((resolve) => {
    /* Each thing done to the page is noted with how to undo it, as it is done. */
    const undo = [];
    let over = false;
    let going = false;
    let player = null;
    let sheet = null;
    let before = null; // what held the keyboard when the sheet took it
    const started = performance.now();

    const end = (how) => {
      if (over) return;
      over = true;
      const stats = player ? player.stats() : {};
      try {
        if (player) player.free();
      } catch {
        // The page is given back all the same.
      }
      // Where the keyboard was is noted before the sheet goes, or it would be lost with it.
      const held = sheet ? sheet.contains(document.activeElement) || document.activeElement === document.body : false;
      for (const step of undo.reverse()) {
        try {
          step();
        } catch {
          // One step failing does not keep the others from running.
        }
      }
      if (sheet) sheet.remove();
      root.dataset.intro = 'done';
      root.dataset.introEnd = how;
      if (held) {
        if (before && before.isConnected && !before.disabled) before.focus({ preventScroll: true });
        if (!before || document.activeElement !== before) land(plan.returnFocus);
      }
      const detail = { how, seconds: Number(((performance.now() - started) / 1000).toFixed(2)), ...stats };
      if (new URLSearchParams(window.location.search).has('intro-stats')) report(detail);
      document.dispatchEvent(new CustomEvent('intro:end', { detail }));
      resolve(how);
    };

    /** Leave at once: Skip, Escape, or something gone wrong. A short fade, then the page. */
    const leave = (how) => {
      if (going) return;
      going = true;
      try {
        if (player) player.halt();
      } catch {
        // It leaves all the same.
      }
      if (!sheet) return end(how);
      sheet.dataset.state = 'leaving';
      window.setTimeout(() => end(how), 420);
    };

    /** It has played to its end. */
    const finish = (exit) => {
      if (going) return;
      going = true;
      if (exit === 'through' || !sheet) return end('played');
      sheet.dataset.state = exit === 'fade' ? 'fading' : 'lifting';
      // The lift is an animation in the stylesheet. If its end never comes, this timer is the end.
      window.setTimeout(() => end('played'), plan.time.lift * 1000 + 150);
    };

    try {
      // The cover that stands in until this script runs lifts by itself after a few seconds, in
      // the stylesheet. If it has begun to, or the stylesheet never came, the page is already in
      // front of its reader and the intro is not played over it.
      const cover = window.getComputedStyle(root, '::before');
      if (cover.content === 'none' || cover.visibility === 'hidden' || Number(cover.opacity) < 1) return end('late');

      sheet = document.createElement('div');
      sheet.className = 'intro-sheet';
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      // What a screen reader says in place of the pictures: the words the intro shows.
      const said = [plan.wordmark.text, plan.line && plan.line.text, plan.card && plan.card.text, plan.card && (plan.card.line && plan.card.line.text ? plan.card.line.text : plan.card.line)];
      sheet.setAttribute('aria-label', plan.label || `${said.filter((part) => typeof part === 'string' && part.trim()).map((part) => part.replace(/\s+/g, ' ').trim()).join('. ')}. Intro`);
      sheet.tabIndex = -1;
      sheet.setAttribute('data-lenis-prevent', ''); // a smooth-scroll library that honours this leaves the wheel alone
      sheet.style.setProperty('--intro-lift', `${plan.time.lift}s`);
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      const skip = document.createElement('button');
      skip.type = 'button';
      skip.className = 'intro-skip';
      skip.textContent = plan.skip;
      sheet.append(canvas, skip);
      document.body.append(sheet);
      root.dataset.intro = 'playing';

      // The last resort. However it goes wrong, the sheet does not outstay the intro by long.
      // Only time with the tab in front counts, so it still plays for a reader who comes back.
      let looked = 0;
      let allowed = 12;
      const watch = window.setInterval(() => {
        if (document.hidden) return;
        looked += 0.25;
        if (looked > allowed) leave('failed');
      }, 250);
      undo.push(() => window.clearInterval(watch));

      // While it plays it is a dialog: nothing behind it can be reached. What held the keyboard is noted first: it gets
      // the keyboard back when this is over, so the page is as it would have been had the intro not played.
      const active = document.activeElement;
      before = active && active !== document.body && !sheet.contains(active) ? active : null;
      for (const other of document.body.children) {
        if (other === sheet || other.inert || /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(other.tagName)) continue;
        other.inert = true;
        undo.push(() => {
          other.inert = false;
        });
      }
      sheet.focus({ preventScroll: true });

      // The page stays where it is. Its scrollbar is left alone, so nothing shifts when it is over.
      const at = [window.scrollX, window.scrollY];
      const still = (event) => event.preventDefault();
      const pin = () => {
        if (window.scrollX !== at[0] || window.scrollY !== at[1]) window.scrollTo({ left: at[0], top: at[1], behavior: 'instant' });
      };
      window.addEventListener('wheel', still, { passive: false });
      window.addEventListener('touchmove', still, { passive: false });
      window.addEventListener('scroll', pin);
      undo.push(() => {
        window.removeEventListener('wheel', still);
        window.removeEventListener('touchmove', still);
        window.removeEventListener('scroll', pin);
      });

      const moves = new Set([' ', 'PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp']);
      const loose = !('inert' in HTMLElement.prototype);
      const onKey = (event) => {
        if (event.key === 'Escape') leave('skipped');
        else if (event.key === 'Tab' && loose) {
          // A browser too old to know "inert" would let Tab walk into the page behind.
          event.preventDefault();
          skip.focus();
        } else if (moves.has(event.key) && event.target !== skip) event.preventDefault();
      };
      window.addEventListener('keydown', onKey);
      undo.push(() => window.removeEventListener('keydown', onKey));
      skip.addEventListener('click', () => leave('skipped'));

      // A reader who asks for less motion while it plays is taken at their word.
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onCalm = () => calm.matches && leave('skipped');
      calm.addEventListener?.('change', onCalm);
      undo.push(() => calm.removeEventListener?.('change', onCalm));

      player = createPlayer(sheet, canvas, plan, {
        timed: (seconds) => {
          allowed = seconds + plan.patience + 4;
        },
        finish,
        fail: () => leave('failed'),
      });
      const onResize = () => player.resize();
      window.addEventListener('resize', onResize);
      undo.push(() => window.removeEventListener('resize', onResize));
    } catch {
      leave('failed');
    }
  });
}

/** Fill in what the plan leaves to the page: its colours from the stylesheet, its type from the page's heading. */
function settle(plan) {
  const style = window.getComputedStyle(root);
  const from = (value, name, fallback) => (value !== undefined ? value : style.getPropertyValue(name).trim() || fallback);
  const c = plan.colours;
  c.ground = from(c.ground, '--intro-ground', '#14161b');
  c.line = from(c.line, '--intro-ink', '#f3efe7');
  c.fill = from(c.fill, '--intro-ink', c.line);
  c.glow = from(c.glow, '--intro-glow', null);
  if (c.glow === 'none') c.glow = null;
  const heading = window.getComputedStyle(document.querySelector('h1') || document.body);
  const w = plan.wordmark;
  if (!w.family) w.family = heading.fontFamily || 'serif';
  if (!w.weight) w.weight = Number(heading.fontWeight) || 700;
}

/** Put the keyboard on the page, without scrolling it. */
function land(selector) {
  const target = selector ? document.querySelector(selector) : null;
  if (!target) return;
  if (!target.hasAttribute('tabindex')) {
    // It is a place to start from, not a control, so it takes the keyboard without a ring round
    // the whole page. Both marks are taken off again when the keyboard moves on.
    const ring = target.style.outline;
    target.setAttribute('tabindex', '-1');
    target.style.outline = 'none';
    target.addEventListener(
      'blur',
      () => {
        target.removeAttribute('tabindex');
        target.style.outline = ring;
      },
      { once: true },
    );
  }
  target.focus({ preventScroll: true });
}

/** With "?intro-stats" in the address, how it went is written on the page: the way to read it on a phone. */
function report(detail) {
  const box = document.createElement('pre');
  box.textContent = Object.entries(detail).map(([key, value]) => `${key}: ${value}`).join('\n');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483000;margin:0;padding:8px 12px;background:#000;color:#fff;font:12px/1.5 ui-monospace,monospace';
  box.addEventListener('click', () => box.remove());
  document.body.append(box);
}

/* ------------------------------------------------------------------------------------------ */
/* The wordmark: its pieces, where each stands, how long its outline is and where it opens. */

/* Everything about the wordmark is measured at this size and scaled when drawn. */
const REF = 200;

function fontOf(spec, px) {
  return `${spec.style || 'normal'} ${spec.weight || 400} ${px}px ${spec.family}`;
}

/** The pieces of a line that are traced one after another. */
function piecesOf(text, split) {
  // Scripts whose letters join are kept in whole words: drawn apart they would come unjoined.
  const joined = /[؀-ࣿ᠀-᢯]/.test(text);
  const how = split === 'auto' ? (joined ? 'words' : 'letters') : split;
  if (how === 'none') return [text];
  if (how === 'words') return text.split(/(\s+)/).filter((part) => part !== '');
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

function buildMark(spec) {
  const glyphs = [];
  let box;
  if (Array.isArray(spec.paths) && spec.paths.length && spec.viewBox) {
    const [vx, vy, vw, vh] = spec.viewBox;
    const a = REF / vh;
    const move = new DOMMatrix([a, 0, 0, a, -a * (vx + vw / 2), -a * (vy + vh / 2)]);
    for (const entry of spec.paths) {
      const path = new Path2D();
      path.addPath(new Path2D(typeof entry === 'string' ? entry : entry.d), move);
      // A piece may keep a colour of its own when it fills (a mark with one coloured part): { d, fill }.
      glyphs.push({ path, rule: (typeof entry === 'object' && entry.rule) || 'nonzero', fill: (typeof entry === 'object' && entry.fill) || null, lit: (typeof entry === 'object' && entry.lit) || null, ink: null });
    }
    box = { x: (-a * vw) / 2, y: -REF / 2, w: a * vw, h: REF };
    return { glyphs, box, font: null };
  }
  const [, m] = makeCanvas(1, 1);
  m.font = fontOf(spec, REF);
  const lines = String(spec.text).split('\n').map((line) => line.trim()).filter(Boolean);
  const track = (spec.tracking || 0) * REF;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  lines.forEach((text, row) => {
    const parts = piecesOf(text, spec.split);
    const y = row * REF * (spec.leading || 1);
    const width = m.measureText(text).width + track * Math.max(0, parts.length - 1);
    let before = '';
    parts.forEach((part, n) => {
      // Measured from the start of the line each time, so letters keep the font's own fit.
      const x = m.measureText(before).width + track * n - width / 2;
      before += part;
      if (!part.trim()) return;
      const size = m.measureText(part);
      const ink = { l: x - size.actualBoundingBoxLeft, r: x + size.actualBoundingBoxRight, t: y - size.actualBoundingBoxAscent, b: y + size.actualBoundingBoxDescent };
      glyphs.push({ text: part, x, y, ink });
      left = Math.min(left, ink.l);
      right = Math.max(right, ink.r);
      top = Math.min(top, ink.t);
      bottom = Math.max(bottom, ink.b);
    });
  });
  if (!glyphs.length) throw new Error('intro: the wordmark has no letters');
  // The middle of the ink is the middle of the wordmark.
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  for (const g of glyphs) {
    g.x -= cx;
    g.y -= cy;
    g.ink = { l: g.ink.l - cx, r: g.ink.r - cx, t: g.ink.t - cy, b: g.ink.b - cy };
  }
  return { glyphs, box: { x: left - cx, y: top - cy, w: right - left, h: bottom - top }, font: fontOf(spec, REF) };
}

const fillGlyph = (x, g) => (g.path ? x.fill(g.path, g.rule) : x.fillText(g.text, g.x, g.y));
const strokeGlyph = (x, g) => (g.path ? x.stroke(g.path) : x.strokeText(g.text, g.x, g.y));

function setType(x, mark) {
  x.lineJoin = 'round';
  x.lineCap = 'round';
  if (!mark.font) return;
  x.font = mark.font;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
}

/** The pixel of a mask farthest from its edge, and how far that is (a two-pass distance map). */
function widest(mask, w, h, want) {
  const far = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) far[i] = mask[i] ? 1e6 : 0;
  const at = (px, py) => (px < 0 || py < 0 || px >= w || py >= h ? 0 : far[py * w + px]);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      if (far[i]) far[i] = Math.min(far[i], at(px - 1, py) + 1, at(px, py - 1) + 1, at(px - 1, py - 1) + 1.414, at(px + 1, py - 1) + 1.414);
    }
  }
  let best = 0;
  let bx = w / 2;
  let by = h / 2;
  for (let py = h - 1; py >= 0; py--) {
    for (let px = w - 1; px >= 0; px--) {
      const i = py * w + px;
      if (!far[i]) continue;
      far[i] = Math.min(far[i], at(px + 1, py) + 1, at(px, py + 1) + 1, at(px + 1, py + 1) + 1.414, at(px - 1, py + 1) + 1.414);
      if (far[i] > best) {
        best = far[i];
        bx = px;
        by = py;
      }
    }
  }
  // A point that was asked for, if it is well inside: how far it is from the edge there.
  if (want && want.x >= 0 && want.y >= 0 && want.x < w && want.y < h) {
    const reach = far[Math.floor(want.y) * w + Math.floor(want.x)];
    if (reach > 2) return { x: want.x, y: want.y, r: reach - 0.5, asked: true };
  }
  return { x: bx + 0.5, y: by + 0.5, r: Math.max(best - 0.5, 0.5) };
}

/** The smallest outline with no dents that holds all the points (given as x, y pairs, sorted by x). */
function hullOf(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}

/**
  Measure each piece by drawing it small and looking at the result, which works the same for
  live text in any font and for a logo's paths:
    - pen: how long a dash must be to draw its whole outline, so the pen arrives exactly on time;
    - door: the space the piece holds (its outline with the dents filled in: the bowl of an o,
      the cup of a U), as a shape, and the middle of the widest part of it. That is what opens
      when the view flies through, because a bowl covers the screen far sooner than a stroke.
*/
function study(mark, given) {
  const a = Math.min(0.6, 760 / mark.box.w, 380 / mark.box.h);
  const pad = 8;
  const cw = Math.ceil(mark.box.w * a) + pad * 2;
  const ch = Math.ceil(mark.box.h * a) + pad * 2;
  const [c, x] = makeCanvas(cw, ch, { willReadFrequently: true });
  const wipe = () => {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cw, ch);
    x.setTransform(a, 0, 0, a, pad - mark.box.x * a, pad - mark.box.y * a);
    setType(x, mark);
    x.fillStyle = x.strokeStyle = '#000';
  };
  const px = (m, axis) => pad + (m - mark.box[axis]) * a;
  const units = (p, axis) => mark.box[axis] + (p - pad) / a;

  mark.glyphs.forEach((g, index) => {
    // Where its ink is, in pixels of this small canvas.
    let l = g.ink ? Math.max(0, Math.floor(px(g.ink.l, 'x')) - 3) : 0;
    let t = g.ink ? Math.max(0, Math.floor(px(g.ink.t, 'y')) - 3) : 0;
    let w = g.ink ? Math.min(cw, Math.ceil(px(g.ink.r, 'x')) + 3) - l : cw;
    let h = g.ink ? Math.min(ch, Math.ceil(px(g.ink.b, 'y')) + 3) - t : ch;
    wipe();
    fillGlyph(x, g);
    let data = x.getImageData(l, t, Math.max(1, w), Math.max(1, h)).data;
    w = Math.max(1, w);
    h = Math.max(1, h);

    // Each row's first and last inked pixel: enough to find its bounds and the shape with no dents.
    const rim = [];
    let x0 = w;
    let x1 = -1;
    let y0 = h;
    let y1 = -1;
    const mask = new Uint8Array(w * h);
    for (let py = 0; py < h; py++) {
      let first = -1;
      let last = -1;
      for (let qx = 0; qx < w; qx++) {
        if (data[(py * w + qx) * 4 + 3] > 127) {
          mask[py * w + qx] = 1;
          if (first < 0) first = qx;
          last = qx;
        }
      }
      if (first < 0) continue;
      rim.push([first, py], [last + 1, py], [first, py + 1], [last + 1, py + 1]);
      x0 = Math.min(x0, first);
      x1 = Math.max(x1, last);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    if (x1 < 0) {
      // Nothing was drawn (a font without this letter). It takes no part.
      g.blank = true;
      g.ink = g.ink || { l: 0, r: 0, t: 0, b: 0 };
      g.pen = 1;
      g.door = { x: 0, y: 0, r: 1, plump: 0, shape: new Path2D() };
      return;
    }
    if (!g.ink) g.ink = { l: units(l + x0, 'x'), r: units(l + x1 + 1, 'x'), t: units(t + y0, 'y'), b: units(t + y1 + 1, 'y') };

    // The shape with no dents, drawn a little inside itself so the letter's own crisp edge
    // stays the edge wherever the two run together.
    const hull = hullOf(rim);
    const mx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
    const my = hull.reduce((s, p) => s + p[1], 0) / hull.length;
    const reach = Math.min(...hull.map((p, i) => {
      const n = hull[(i + 1) % hull.length];
      return Math.abs((n[0] - p[0]) * (my - p[1]) - (n[1] - p[1]) * (mx - p[0])) / Math.hypot(n[0] - p[0], n[1] - p[1]);
    }));
    const tuck = Math.max(0.5, 1 - 1.6 / Math.max(reach, 2));
    const shape = new Path2D();
    hull.forEach((p, i) => {
      const ux = units(l + mx + (p[0] - mx) * tuck, 'x');
      const uy = units(t + my + (p[1] - my) * tuck, 'y');
      if (i) shape.lineTo(ux, uy);
      else shape.moveTo(ux, uy);
    });
    shape.closePath();
    wipe();
    x.fill(shape);
    fillGlyph(x, g);
    const whole = x.getImageData(l, t, w, h).data;
    const open = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) open[i] = whole[i * 4 + 3] > 127 ? 1 : 0;
    // The plan may have said where the view goes through this piece. It is kept if it is well inside the opening.
    const want = given && given.piece === index ? { x: px(given.x, 'x') - l, y: px(given.y, 'y') - t } : null;
    const mid = widest(open, w, h, want);
    // How round its rim is, whatever its size: 1 for a circle, 0.79 for a square, less for a
    // wedge, least for a stem. An o, an e and a c come out near 1 and an H near 0.8.
    let twice = 0;
    let rim2 = 0;
    hull.forEach((p, i) => {
      const n = hull[(i + 1) % hull.length];
      twice += p[0] * n[1] - n[0] * p[1];
      rim2 += Math.hypot(n[0] - p[0], n[1] - p[1]);
    });
    const plump = Math.min(1, (2 * Math.PI * Math.abs(twice)) / Math.max(1, rim2 * rim2));
    g.door = mid.asked ? { x: given.x, y: given.y, r: mid.r / a, plump, shape } : { x: units(l + mid.x, 'x'), y: units(t + mid.y, 'y'), r: mid.r / a, plump, shape };

    // How long its outline is: the shortest dash that draws all of it.
    const inked = (dash) => {
      wipe();
      x.lineWidth = 2.4 / a;
      x.setLineDash(dash ? [dash, REF * 400] : []);
      strokeGlyph(x, g);
      x.setLineDash([]);
      const seen = x.getImageData(l, t, w, h).data;
      let n = 0;
      for (let i = 3; i < seen.length; i += 4) if (seen[i] > 60) n++;
      return n;
    };
    const all = inked(0) * 0.985;
    let hi = REF * 2;
    let lo = 0;
    while (inked(hi) < all && hi < REF * 80) {
      lo = hi;
      hi *= 2;
    }
    for (let i = 0; i < 8; i++) {
      const half = (lo + hi) / 2;
      if (inked(half) >= all) hi = half;
      else lo = half;
    }
    g.pen = hi * 1.02;
  });
  c.width = c.height = 0;
  mark.glyphs = mark.glyphs.filter((g) => !g.blank);
  if (!mark.glyphs.length) throw new Error('intro: the wordmark drew nothing');
}

/* ------------------------------------------------------------------------------------------ */
/* Pictures. */

const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent);

/**
  Open a picture ready to draw, no larger than `limit` pixels on its longer side.
  `source` is an address, or a list tried in order (AVIF first, then WebP or JPEG).
*/
async function openPicture(source, limit, signal) {
  let last;
  for (const src of Array.isArray(source) ? source : [source]) {
    try {
      // Safari's bitmaps were not to be trusted for a long time, so there the picture is an <img>.
      if (typeof createImageBitmap === 'function' && !webkit) {
        const reply = await fetch(src, { signal });
        if (!reply.ok) throw new Error(`intro: ${src} answered ${reply.status}`);
        let image = await createImageBitmap(await reply.blob());
        const longer = Math.max(image.width, image.height);
        if (limit && longer > limit * 1.25) {
          // A picture larger than the screen can show it only costs memory.
          const small = await createImageBitmap(image, { resizeWidth: Math.round((image.width * limit) / longer), resizeHeight: Math.round((image.height * limit) / longer), resizeQuality: 'high' });
          image.close();
          image = small;
        }
        return { image, w: image.width, h: image.height, close: () => image.close() };
      }
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
      await image.decode();
      if (signal && signal.aborted) throw new Error('intro: left');
      return { image, w: image.naturalWidth, h: image.naturalHeight, close: () => image.removeAttribute('src') };
    } catch (error) {
      if (signal && signal.aborted) throw error;
      last = error;
    }
  }
  throw last || new Error('intro: no picture');
}

/** A silent film that plays by itself, or its poster if the browser will not play it. */
async function openFilm(spec, limit, signal) {
  const film = document.createElement('video');
  film.muted = true;
  film.loop = true;
  film.playsInline = true;
  film.preload = 'auto';
  film.src = spec.video;
  const shut = () => {
    film.pause();
    film.removeAttribute('src');
    film.load();
  };
  try {
    await new Promise((ok, no) => {
      film.addEventListener('canplay', ok, { once: true });
      film.addEventListener('error', () => no(new Error('intro: the film would not open')), { once: true });
      signal?.addEventListener('abort', () => no(new Error('intro: left')), { once: true });
    });
    await film.play();
    return { image: film, w: film.videoWidth, h: film.videoHeight, close: shut };
  } catch (error) {
    shut();
    if (spec.poster && !(signal && signal.aborted)) return openPicture(spec.poster, limit, signal);
    throw error;
  }
}

/* How far behind (+) or in front of (-) a world's own plane things stand, in flight units. */
const BACKDROP = 1.3;
const FLAT = 3; // a world that is one photograph hangs this far back, so it only drifts
/* Nothing nearer the eye than this is drawn, and things fade over the stretch before it. */
const NEAR = 0.06;
const FADE = 0.26;
/* Each coarser step the canvas can take when frames come late. */
const STEPS = [1, 0.8, 0.64, 0.5];
/* How long the end card takes to settle from the size it comes in at. */
const ARRIVE = 0.75;
// A card's own light (card.glow), in seconds after it has closed: the wait, the pass down it, the peak, the dying away.
const FLARE = { wait: 0.35, pass: 0.5, peak: 0.45, fade: 1.1 };

/* ------------------------------------------------------------------------------------------ */
/* The player: one clock, and what is on the canvas at each moment of it. */

function createPlayer(sheet, canvas, plan, on) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    on.fail();
    return { halt() {}, free() {}, resize() {}, stats: () => ({}) };
  }

  const colours = plan.colours;
  const T = plan.time;
  // Light only shows on a dark ground. On a light sheet the outline is drawn plain.
  const glow = colours.glow && isDark(colours.ground) ? colours.glow : null;

  const query = new URLSearchParams(window.location.search);
  // For looking at one moment: "?intro=1&intro-at=3.2" holds it there.
  const heldAt = query.has('intro-at') ? Number(query.get('intro-at')) : NaN;
  // A page that is not on a screen is given no frames. "&intro-timer" draws from a timer instead.
  const byTimer = query.has('intro-timer');
  const nextFrame = (run) => (byTimer ? window.setTimeout(() => run(performance.now()), 16) : window.requestAnimationFrame(run));
  const dropFrame = (id) => (byTimer ? window.clearTimeout(id) : window.cancelAnimationFrame(id));

  let W = 0;
  let H = 0;
  let q = 1; // canvas pixels to a CSS pixel
  let coarser = 0; // how many times it has been stepped down
  let name = null; // the wordmark the intro opens on
  let card = null; // the card it ends on, if the plan has one
  let worlds = [];
  let pending = null; // pictures on their way
  let warmed = true;
  let exit = 'through';
  let beats = null;
  let flight = null;
  let stopped = false;
  let freed = false;
  let finishing = false;
  let frame = 0;
  let t = 0;
  let last = 0;
  let waited = 0;
  let drew = false;
  let lost = 0;
  let sheetCanvas = null; // the dark sheet is drawn here when there is a picture to lay it over
  let sheetCtx = null;
  let small = null; // a small copy of the picture, for the wind on the way out
  let startAt = { x: 0, y: 0 }; // where the point the view flies at stands before it sets off
  const abort = new AbortController();
  const tally = { frames: 0, late: 0, worst: 0, beat: 0, early: [], recent: [], cooling: 0, born: performance.now(), first: 0 };

  /* ---- titles: the wordmark, the end card, and the drawings kept of each -------------------- */

  /**
    A title is a set of letters and the drawings kept of it, so that while it stands still a
    frame costs a few copies and no more:
      ink   its outline, as far as the pen has come
      aura  the light round that outline (the outline, softened)
      halo  the light behind the letters (the letters, softened)
  */
  function makeTitle(spec, through) {
    const mark = buildMark(spec);
    // The plan may give the point the view goes through, in the units of its paths (see defaults.wordmark.door).
    let given = null;
    if (Array.isArray(spec.door) && spec.viewBox && Number.isInteger(through)) {
      const [vx, vy, vw, vh] = spec.viewBox;
      given = { piece: through, x: ((spec.door[0] - vx - vw / 2) * REF) / vh, y: ((spec.door[1] - vy - vh / 2) * REF) / vh };
    }
    study(mark, given);
    let into = 0;
    if (through === 'auto' || through == null) {
      // The piece that makes the best doorway. Round comes before roomy: a round opening reads
      // as a window, a boxy or a lopsided one as a slab. It leans toward the middle, since
      // entering the first or the last letter sends the rest of the name off one side. And a
      // letter comes before a sign (an ampersand, a plus), whose outline is a blob.
      let best = -1;
      mark.glyphs.forEach((g, i) => {
        const off = Math.abs((g.ink.l + g.ink.r) / 2) / Math.max(1, mark.box.w / 2);
        const sign = g.text && !/[\p{L}\p{N}]/u.test(g.text) ? 0.6 : 1;
        const score = g.door.r * g.door.plump ** 4 * (1 - 0.4 * off) * sign;
        if (score > best) {
          best = score;
          into = i;
        }
      });
    } else into = Math.min(Math.max(0, Number(through) || 0), mark.glyphs.length - 1);
    // A title that lights by itself (an end card with `glow`): the colour of its light, and what its pieces turn to.
    const flare = spec.glow ? { glow: spec.glow, lit: spec.lit || spec.glow } : null;
    return { mark, into, flare, line: spec.line || null, k: 1, centre: { x: 0, y: 0 }, pen: 1, tag: 14, rest: null, ink: null, inkCtx: null, aura: null, auraCtx: null, halo: null, soft: [], inked: [], inkAt: -1 };
  }

  /** Fit a title to the screen (`share` of the room a wordmark may take) and make its kept drawings. */
  function sizeTitle(title, share) {
    const { mark } = title;
    const room = W * (W >= H ? plan.fit.wide : plan.fit.tall) * share;
    const k = Math.min(room / mark.box.w, (H * plan.fit.high * share) / mark.box.h);
    const letter = REF * k;
    title.k = k;
    title.pen = Math.min(2.6, Math.max(1.1, letter * 0.011));
    title.tag = Math.min(26, Math.max(14, letter * ((title.line && title.line.size) || 0.16)));
    // A line under it lifts it a little, from the first frame, so nothing moves when the line comes.
    title.centre = { x: W / 2, y: H / 2 - (title.line ? title.tag * 0.9 : 0) };
    const reach = letter * 0.8; // how far its light spreads
    const w = mark.box.w * k + reach * 2;
    const h = mark.box.h * k + reach * 2;
    const fine = Math.min(q, Math.sqrt(3e6 / (w * h)));
    title.rest = { x: mark.box.x * k - reach, y: mark.box.y * k - reach, w, h, fine };
    [title.ink, title.inkCtx] = makeCanvas(w * fine, h * fine);
    [title.aura, title.auraCtx] = makeCanvas(title.ink.width / 2, title.ink.height / 2);
    title.soft = [];
    // a title with a light of its own is softened two steps further, for a wide halo
    for (let i = 0, sw = title.ink.width / 2, sh = title.ink.height / 2; i < (title.flare ? 7 : 5); i++, sw /= 2, sh /= 2) title.soft.push(makeCanvas(Math.max(2, sw), Math.max(2, sh)));
    title.inked = mark.glyphs.map(() => 0);
    title.inkAt = -1;
    // A card's own light is a bright rim close round each piece and a faint wide halo, with little in between, so that
    // pieces that stand close together (the strokes of a mark) stay apart at the height of the flare.
    const light = title.flare ? title.flare.glow : glow;
    title.halo = light
      ? soften(title, (x) => {
          for (const g of mark.glyphs) fillGlyph(x, g);
        }, title.flare ? [0.5, 0.45, 0.16, 0.1, 0.14, 0.22, 0.22] : [0.2, 0.34, 0.5, 0.6, 0.5], null, light)
      : null;
  }

  /** Aim one of a title's kept drawings so that its own units land in the right place on it. */
  function aimRest(title, x, scale) {
    x.setTransform(title.k * scale, 0, 0, title.k * scale, -title.rest.x * scale, -title.rest.y * scale);
    setType(x, title.mark);
  }

  /**
    A soft copy of a drawing, in the colour of the light, with no blur: the drawing is halved
    again and again, and the halves are laid back over each other at full size. `from` is a
    canvas, or a function that draws the sharp picture.
  */
  function soften(title, from, strengths, into, light = glow) {
    const { soft } = title;
    const [c0, x0] = soft[0];
    x0.setTransform(1, 0, 0, 1, 0, 0);
    x0.clearRect(0, 0, c0.width, c0.height);
    if (typeof from === 'function') {
      aimRest(title, x0, c0.width / title.rest.w);
      x0.fillStyle = light;
      from(x0);
    } else x0.drawImage(from, 0, 0, c0.width, c0.height);
    for (let i = 1; i < soft.length; i++) {
      const [c, x] = soft[i];
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, c.width, c.height);
      x.imageSmoothingQuality = 'high';
      x.drawImage(soft[i - 1][0], 0, 0, c.width, c.height);
    }
    const [out, o] = into || makeCanvas(c0.width, c0.height);
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.clearRect(0, 0, out.width, out.height);
    o.globalCompositeOperation = 'lighter';
    o.imageSmoothingQuality = 'high';
    strengths.forEach((strength, i) => {
      o.globalAlpha = strength;
      o.drawImage(soft[i][0], 0, 0, out.width, out.height);
    });
    // Whatever colour it was drawn in, the light is the colour of the light.
    o.globalCompositeOperation = 'source-in';
    o.globalAlpha = 1;
    o.fillStyle = light;
    o.fillRect(0, 0, out.width, out.height);
    o.globalCompositeOperation = 'source-over';
    return out;
  }

  /**
    Bring a title's kept outline up to the moment `now`, where `reachOf` says how far along
    each piece the pen has come. Each frame adds only the stretch covered since the last, as
    one short dash, so a whole letter is never drawn again and again.
  */
  function inkTo(title, now, reachOf) {
    const { mark, inkCtx } = title;
    if (now < title.inkAt) {
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.clearRect(0, 0, title.ink.width, title.ink.height);
      title.inked = mark.glyphs.map(() => 0);
    }
    let changed = title.inkAt < 0;
    title.inkAt = now;
    aimRest(title, inkCtx, title.rest.fine);
    inkCtx.strokeStyle = colours.line;
    inkCtx.lineWidth = title.pen / title.k;
    mark.glyphs.forEach((g, i) => {
      const reached = reachOf(g, i);
      if (reached <= title.inked[i] + 0.01) return;
      const from = Math.max(0, title.inked[i] - 1);
      inkCtx.setLineDash([reached - from, REF * 400]);
      inkCtx.lineDashOffset = -from;
      strokeGlyph(inkCtx, g);
      title.inked[i] = reached;
      changed = true;
    });
    inkCtx.setLineDash([]);
    if (changed && glow) soften(title, title.ink, [0.28, 0.4, 0.5, 0.5, 0.4], [title.aura, title.auraCtx]);
  }

  /** How many times its size a title must be seen before the opening of its entered letter covers the screen. */
  const coverOf = (title) => (Math.hypot(W, H) * 0.53) / (title.mark.glyphs[title.into].door.r * title.k);

  /* ---- the plan of the journey ------------------------------------------------------------ */

  function schedule() {
    const n = name.mark.glyphs.length;
    const apart = n > 1 ? Math.min(T.apart, (T.spread ?? 1.2) / (n - 1)) : 0;
    const b = { apart };
    b.trace = T.settle;
    b.traced = b.trace + apart * (n - 1) + T.each;
    b.light = b.traced - Math.min(0.35, T.each * 0.25);
    b.fill = b.light + T.light * 0.45;
    b.lit = Math.max(b.light + T.light, b.fill + T.fill);
    b.tag = b.lit - 0.25;
    b.open = b.lit + T.hold + (name.line ? 0.5 : 0);
    b.dive = b.open + T.open * 0.3;

    // The flight. One unit is the distance from the eye to the sheet when it sets off, so the
    // sheet is seen 1 / (what is left of that unit) times its size: gently for most of the way,
    // and rushing past at the end, as anything does that one flies through.
    const gather = Math.min(0.5, T.dive * 0.34);
    const slow = 1 / (T.dive - gather / 2); // the speed it comes up to the sheet at
    // The worlds must stand more than a unit apart, or the view would come to rest in front of
    // the last but one. So after a long, slow approach to the letters it picks up, once through
    // them, to the speed that keeps the worlds `T.world` apart in time and that far in space.
    const speed = worlds.length ? Math.max(slow, 1.08 / T.world) : slow;
    const shift = speed > slow ? 0.6 : 0; // how long it takes to pick up, from the sheet on
    const lag = (speed - slow) * shift * 0.5; // the ground lost while picking up
    const gap = speed * T.world;
    worlds.forEach((world, i) => {
      world.z = gap * (i + 1) - lag;
    });
    const land = worlds.length ? worlds[worlds.length - 1].z : 0;
    const brake = 0.8;
    const tCruise = T.dive + (land - 1 + lag - (speed * brake) / 2) / speed; // when it starts to slow
    flight = { gather, slow, speed, shift, lag, land, brake, tCruise, tStop: tCruise + brake };

    if (!worlds.length) b.exit = b.over = b.end = b.dive + T.dive;
    else {
      b.exit = b.dive + flight.tStop + T.rest; // the view leaves the last world
      if (card) {
        b.card = b.exit + T.rush * 0.5; // the card's sheet comes in, its letters huge
        b.shut = b.card + ARRIVE; // it has settled; the letters close and light
        b.over = b.shut + 0.7 + (card.line ? 0.5 : 0) + T.card;
      } else b.over = b.exit;
      b.end = b.over + T.lift;
    }
    beats = b;
    on.timed(b.end);
  }

  /** Where the eye is, `s` seconds after setting off. The sheet is at 0 and the eye starts at -1. */
  function eye(s) {
    const { gather, slow, speed, shift, lag, land, brake, tCruise, tStop } = flight;
    if (s <= 0) return -1;
    if (s < gather) return -1 + (slow * s * s) / (2 * gather);
    if (s < T.dive) return -1 + slow * (s - gather / 2);
    const u = s - T.dive; // since it passed through the sheet
    if (u < shift) return slow * u + ((speed - slow) * u * u) / (2 * shift);
    if (!worlds.length || s < tCruise) return speed * u - lag;
    if (s < tStop) return land - 1 - (speed * (tStop - s) ** 2) / (2 * brake);
    // At rest it still creeps forward, so the picture is never quite still.
    return land - 1 + 0.012 * (s - tStop);
  }

  /** On the way out: back from where it rested to where it began, `u` seconds after leaving. */
  function eyeBack(u) {
    const from = eye(beats.exit - beats.dive);
    return from + (-1 - from) * pace(clamp01(u / T.rush), 0.3);
  }

  /* ---- sizes -------------------------------------------------------------------------------- */

  function measure() {
    W = sheet.clientWidth;
    H = sheet.clientHeight;
    const memory = navigator.deviceMemory || 8;
    const finest = memory <= 2 ? 1 : memory <= 4 ? 1.5 : 2;
    const base = Math.min(window.devicePixelRatio || 1, finest, Math.sqrt(5e6 / (W * H)));
    q = Math.max(base * STEPS[coarser], Math.min(base, 0.75));
    canvas.width = Math.max(1, Math.round(W * q));
    canvas.height = Math.max(1, Math.round(H * q));
    if (sheetCanvas) {
      sheetCanvas.width = canvas.width;
      sheetCanvas.height = canvas.height;
    }
    sizeTitle(name, 1);
    if (card) {
      sizeTitle(card, 0.86);
      inkTo(card, 0, (g) => g.pen); // the card's outline is whole from the start
      small = makeCanvas(canvas.width / 3, canvas.height / 3);
    }
  }

  /* ---- drawing -------------------------------------------------------------------------------- */

  /** Whether any of a piece is on the screen. Most of them are not, during the dive. */
  function inSight(title, g, larger, anchor, p) {
    const s = title.k * larger;
    return (
      p.x + (g.ink.r - anchor.x) * s > -40 &&
      p.x + (g.ink.l - anchor.x) * s < W + 40 &&
      p.y + (g.ink.b - anchor.y) * s > -40 &&
      p.y + (g.ink.t - anchor.y) * s < H + 40
    );
  }

  function fillStyle(x, mark) {
    const f = colours.fill;
    if (!Array.isArray(f)) return f;
    const style = x.createLinearGradient(0, mark.box.y, 0, mark.box.y + mark.box.h);
    f.forEach((colour, i) => style.addColorStop(f.length > 1 ? i / (f.length - 1) : 0, colour));
    return style;
  }

  /**
    The dark sheet with a title on it, seen `larger` times its size with the entered letter's
    opening at `p`. `look` says how far each part has come, from 0 to 1:
      light    the light behind the letters        glowing  the light round the outline
      filled   the letters filled in               open     the letters cut through, as windows
      bowl     the entered letter's bowl opened    lines    the outline
      tag      how far the line under it has come
  */
  function drawTitle(x, title, look, larger, p) {
    const { mark, rest, k } = title;
    const entered = mark.glyphs[title.into];
    const anchor = entered.door;
    const flying = larger > 1.0005;
    const seen = flying ? mark.glyphs.filter((g) => inSight(title, g, larger, anchor, p)) : mark.glyphs;
    const lay = (picture) => x.drawImage(picture, p.x + (rest.x - anchor.x * k) * larger, p.y + (rest.y - anchor.y * k) * larger, rest.w * larger, rest.h * larger);

    x.setTransform(q, 0, 0, q, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.fillStyle = colours.ground;
    x.fillRect(0, 0, W, H);

    if (glow) {
      x.globalCompositeOperation = 'lighter';
      if (look.light > 0.004) {
        x.globalAlpha = Math.min(1, look.light * 0.55);
        lay(title.halo);
      }
      // A flare is the same light laid on again.
      for (let left = look.glowing * 0.9; left > 0.004; left -= 1) {
        x.globalAlpha = Math.min(1, left);
        lay(title.aura);
      }
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }

    // A card's own light: a halo round its pieces, laid on again and again for a flare.
    if (title.flare && title.halo && look.flare > 0.004) {
      x.globalCompositeOperation = 'lighter';
      for (let left = look.flare; left > 0.004; left -= 1) {
        x.globalAlpha = Math.min(1, left);
        lay(title.halo);
      }
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }

    const s = q * k * larger;
    x.setTransform(s, 0, 0, s, q * p.x - s * anchor.x, q * p.y - s * anchor.y);
    setType(x, mark);

    // The letters, filled.
    if (look.filled > 0 && look.open < 1) {
      x.globalAlpha = look.filled;
      const fill = fillStyle(x, mark);
      for (const g of seen) {
        x.fillStyle = g.fill || fill;
        fillGlyph(x, g);
      }
      x.globalAlpha = 1;
      // The light passing down a card: above the line it has reached, each piece is in its lit colour.
      if (title.flare && look.lit > 0) {
        x.save();
        x.beginPath();
        // from the top of its ink to the bottom, whatever room the picture leaves round it
        const top = Math.min(...mark.glyphs.map((g) => g.ink.t));
        const tall = Math.max(...mark.glyphs.map((g) => g.ink.b)) - top;
        x.rect(mark.box.x - mark.box.w, top - tall * 0.02, mark.box.w * 3, tall * 1.04 * look.lit);
        x.clip();
        for (const g of seen) {
          x.fillStyle = g.lit || title.flare.lit;
          fillGlyph(x, g);
        }
        x.restore();
      }
    }

    // The letters, opened: whatever is behind the sheet shows through them. This also clears
    // the light from inside them, so a window is never milky.
    if (look.open > 0) {
      x.globalCompositeOperation = 'destination-out';
      x.fillStyle = '#000';
      x.globalAlpha = look.open;
      for (const g of seen) fillGlyph(x, g);
      if (look.bowl > 0) {
        x.globalAlpha = look.bowl * look.open;
        x.fill(entered.door.shape);
      }
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }

    // The outline. Standing still it is the kept drawing. In flight it is drawn fresh, so it
    // stays sharp, and a line of light does not grow as fast as the sheet it is on.
    if (look.lines > 0.004) {
      if (!flying) {
        x.setTransform(q, 0, 0, q, 0, 0);
        x.globalAlpha = look.lines;
        lay(title.ink);
      } else {
        x.strokeStyle = colours.line;
        x.lineWidth = (title.pen * Math.min(1 + Math.log2(larger) * 0.4, 2.6)) / (k * larger);
        for (const g of seen) {
          // The entered letter's own line would hang in the middle of its opening, so it goes.
          x.globalAlpha = look.lines * (g === entered ? 1 - look.bowl : 1);
          if (x.globalAlpha > 0.004) strokeGlyph(x, g);
        }
      }
      x.globalAlpha = 1;
    }

    // The line under it.
    if (title.line && title.line.text && look.tag > 0.004) {
      x.setTransform(q, 0, 0, q, 0, 0);
      x.font = fontOf({ family: title.line.family || plan.wordmark.family, weight: title.line.weight || 400 }, title.tag);
      x.textAlign = 'center';
      x.textBaseline = 'top';
      x.globalAlpha = look.tag;
      x.fillStyle = colours.line;
      x.fillText(title.line.text, W / 2, title.centre.y + (mark.box.y + mark.box.h) * k + title.tag * 1.1 + (1 - look.tag) * 6, W - 32);
      x.globalAlpha = 1;
    }
  }

  /** How the wordmark looks at the moment `now`, seen `larger` times its size. */
  function nameLook(now, larger) {
    const b = beats;
    const set = now - b.dive;
    const leaving = 1 - ramp(set, 0.05, 0.4); // the light falls away as the view sets off
    return {
      light: easeOut(ramp(now, b.light, T.light)) * leaving,
      glowing: leaving,
      filled: easeInOut(ramp(now, b.fill, T.fill)),
      open: easeInOut(ramp(now, b.open, T.open)),
      // The space the entered letter holds (the bowl of an o) opens as the view nears it.
      bowl: Number.isFinite(larger) ? easeInOut(clamp01((larger - 1.2) / 1.6)) : 1,
      lines: 1 - ramp(set, T.dive * 0.8, T.dive * 0.2),
      tag: easeOut(ramp(now, b.tag, 0.6)) * (1 - ramp(now, b.open - 0.1, 0.3)),
    };
  }

  /** How the end card looks: it comes in as windows, closes, lights with one flare, and its line follows. */
  function cardLook(now) {
    const b = beats;
    const v = now - b.card;
    const shut = easeInOut(ramp(now, b.shut - 0.15, 0.5));
    // A card with a light of its own: once it has closed the light passes down it, flares, and dies away to nothing,
    // which leaves the card standing clean in its lit colours.
    const since = now - (b.shut + FLARE.wait);
    const lit = card.flare ? easeInOut(ramp(since, 0, FLARE.pass)) : 0;
    const flare = card.flare ? easeOut(ramp(since, 0, FLARE.pass)) * (1 + 0.45 * Math.sin(Math.PI * ramp(since, FLARE.pass * 0.5, FLARE.pass + FLARE.peak))) * (1 - easeInOut(ramp(since, FLARE.pass + FLARE.peak, FLARE.fade))) : 0;
    return {
      light: shut,
      glowing: ramp(v, ARRIVE * 0.4, 0.4) * (1 + 1.1 * Math.sin(Math.PI * ramp(now, b.shut, 0.8))),
      filled: 1,
      open: 1 - shut,
      bowl: 1 - easeInOut(ramp(v, ARRIVE * 0.5, ARRIVE * 0.4)),
      lines: ramp(v, ARRIVE * 0.3, 0.3) * (1 - lit),
      tag: easeOut(ramp(now, b.shut + 0.4, 0.6)),
      lit,
      flare,
    };
  }

  /** A world's backdrop: it covers the screen from wherever it is first seen, and only grows. */
  function drawBackdrop(world, c, p) {
    ctx.setTransform(q, 0, 0, q, 0, 0);
    const back = world.backdrop;
    if (!back) {
      ctx.fillStyle = world.colour || colours.ground;
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const depth = world.z + (world.flat ? FLAT : BACKDROP);
    const grown = (depth + 1) / Math.max(depth - c, NEAR);
    const [fx, fy] = world.focus;
    // At its smallest it must reach every edge, from the point the flight is aimed at.
    const needW = (W + Math.abs(startAt.x - W / 2) * 2) / (2 * Math.min(fx, 1 - fx));
    const needH = (H + Math.abs(startAt.y - H / 2) * 2) / (2 * Math.min(fy, 1 - fy));
    const fit = Math.max(needW / back.w, needH / back.h) * grown;
    ctx.drawImage(back.image, p.x - back.w * fit * fx, p.y - back.h * fit * fy, back.w * fit, back.h * fit);
  }

  function drawLayers(world, list, c, p) {
    const unit = Math.min(W, H) / 100;
    for (const layer of list) {
      const away = world.z + layer.depth - c;
      if (away < NEAR) continue;
      const s = unit / away;
      const w = layer.w * s;
      const h = (w * layer.picture.h) / layer.picture.w;
      const x = p.x + layer.x * s;
      const y = p.y + layer.y * s;
      if (x + w < 0 || x - w > W || y + h < 0 || y - h > H) continue;
      ctx.setTransform(q, 0, 0, q, q * x, q * y);
      if (layer.turn) ctx.rotate((layer.turn * Math.PI) / 180);
      if (layer.flip) ctx.scale(-1, 1);
      ctx.globalAlpha = clamp01((away - NEAR) / FADE);
      ctx.drawImage(layer.picture.image, -w / 2, -h / 2, w, h);
    }
    ctx.globalAlpha = 1;
  }

  /** Set the drawing to a world's own plane, in its units, as seen from `c`. */
  function aimWorld(world, c, p) {
    const s = (q * Math.min(W, H)) / 100 / Math.max(world.z - c, NEAR);
    ctx.setTransform(s, 0, 0, s, q * p.x, q * p.y);
  }

  function doorFillsScreen(world, c, p) {
    aimWorld(world, c, p);
    const inside = (px, py) => ctx.isPointInPath(world.door, px, py);
    return inside(1, 1) && inside(canvas.width - 1, 1) && inside(1, canvas.height - 1) && inside(canvas.width - 1, canvas.height - 1);
  }

  /** The worlds, farthest first: each is seen through the doorway of the one before, and nowhere else. */
  function drawWorlds(c, p) {
    let first = 0;
    while (first < worlds.length - 1 && worlds[first].z - c < NEAR) first++;
    const draw = (i) => {
      const world = worlds[i];
      const through = worlds[i + 1] && world.door && world.z - c >= NEAR;
      // What a doorway hides is not drawn at all.
      const hidden = through && doorFillsScreen(world, c, p);
      if (!hidden) {
        drawBackdrop(world, c, p);
        drawLayers(world, world.behind, c, p);
      }
      if (through) {
        ctx.save();
        if (!hidden) {
          aimWorld(world, c, p);
          ctx.clip(world.door);
        }
        draw(i + 1);
        ctx.restore();
      }
      drawLayers(world, world.front, c, p);
    };
    draw(first);
  }

  /**
    Hand each picture to the graphics chip before it is needed, by drawing it once over the
    sheet so faintly that no screen can show it. That first drawing is the one costly moment
    in a picture's life, and here it happens while only the wordmark is on the screen. (Drawn
    under the sheet it would do nothing: a browser skips what it knows is covered.)
  */
  function warm() {
    warmed = true;
    ctx.setTransform(q, 0, 0, q, 0, 0);
    ctx.globalAlpha = 0.004;
    for (const world of worlds) {
      if (world.backdrop) ctx.drawImage(world.backdrop.image, 0, 0, W, H);
      for (const layer of [...world.behind, ...world.front]) ctx.drawImage(layer.picture.image, 0, 0, W, H);
    }
    ctx.globalAlpha = 1;
  }

  /**
    Wind, for the rush back out: the picture so far is copied small and laid over itself, each
    copy a little larger, so everything but the middle is drawn out into streaks pointing away
    from it. No blur is used.
  */
  function wind(strength, p) {
    if (strength < 0.02) return;
    const [c, x] = small;
    x.globalCompositeOperation = 'copy';
    x.drawImage(canvas, 0, 0, c.width, c.height);
    ctx.setTransform(q, 0, 0, q, 0, 0);
    // Many copies a small step apart read as streaks. Few copies far apart read as echoes.
    const copies = 16;
    for (let i = 1; i <= copies; i++) {
      const grown = 1 + strength * 0.026 * i;
      ctx.globalAlpha = 0.3 * (1 - i / (copies + 1));
      ctx.drawImage(c, p.x * (1 - grown), p.y * (1 - grown), W * grown, H * grown);
    }
    ctx.globalAlpha = 1;
  }

  function laySheet() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(sheetCanvas, 0, 0);
  }

  /** Draw the moment `now`. Says whether the intro has reached its end. */
  function draw(now) {
    const b = beats;
    const door = name.mark.glyphs[name.into].door;
    startAt = { x: name.centre.x + door.x * name.k, y: name.centre.y + door.y * name.k };
    const s = now - b.dive;
    const back = card && worlds.length && now >= b.exit; // on the way out to the end card
    const c = back ? eyeBack(now - b.exit) : eye(s);
    // The view glides until the letter it is flying at is in the middle of the screen.
    const glide = easeInOut(ramp(s, 0, T.dive * 0.6));
    const p = { x: startAt.x + (W / 2 - startAt.x) * glide, y: startAt.y + (H / 2 - startAt.y) * glide };
    const larger = c < -0.004 ? 1 / -c : Infinity;
    // The wordmark's sheet is behind the eye once its opening covers the screen. It does not come back.
    const passed = back || larger >= coverOf(name);

    inkTo(name, Math.min(now, b.traced), (g, i) => pace(ramp(now, b.trace + b.apart * i, T.each)) * g.pen);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    if (!worlds.length) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!passed) drawTitle(ctx, name, nameLook(now, larger), larger, p);
      return passed;
    }
    if (now < b.open) {
      drawTitle(ctx, name, nameLook(now, 1), 1, startAt);
      if (!warmed) warm();
      return false;
    }
    drawWorlds(c, p);
    if (!passed) {
      drawTitle(sheetCtx, name, nameLook(now, larger), larger, p);
      laySheet();
    } else if (back) {
      wind(Math.sin(Math.PI * clamp01((now - b.exit) / T.rush)), p);
      if (now >= b.card) {
        // The card comes in so large that the opening of one letter covers the screen, and settles
        // by its size, not its distance: fast while it is huge, gently at the end, which is what
        // lets the huge letters be seen at all.
        const settled = clamp01((now - b.card) / ARRIVE);
        const size = coverOf(card) ** ((1 - settled) ** 3);
        const cd = card.mark.glyphs[card.into].door;
        const home = { x: card.centre.x + cd.x * card.k, y: card.centre.y + cd.y * card.k };
        const at = { x: W / 2 + (home.x - W / 2) * easeOut(settled), y: H / 2 + (home.y - H / 2) * easeOut(settled) };
        drawTitle(sheetCtx, card, cardLook(now), settled >= 1 ? 1 : size, at);
        laySheet();
      }
    }
    return now >= b.over;
  }

  /* ---- the clock ------------------------------------------------------------------------------ */

  function tick(stamp) {
    if (stopped) return;
    frame = nextFrame(tick);
    if (lost) return;
    const gapMs = last ? stamp - last : 16.7;
    last = stamp;
    // A stall holds the clock back. It never makes the intro jump.
    const step = Math.min(gapMs, 100) / 1000;

    if (Number.isFinite(heldAt)) t = heldAt;
    else if (pending && t + step >= beats.open) {
      // The lit wordmark waits for the pictures, for a while. Then it goes on without them.
      t = beats.open;
      waited += step;
      if (waited > plan.patience) dropWorlds();
    } else t += step;

    let done = false;
    try {
      done = draw(t);
      if (!byTimer && keepUp(gapMs)) draw(t); // a canvas is emptied when its size changes, so it is drawn again at once
    } catch {
      stopped = true;
      dropFrame(frame);
      on.fail();
      return;
    }
    if (!drew) {
      drew = true;
      tally.first = performance.now() - tally.born;
      sheet.dataset.state = 'drawing';
    }
    if (done && !Number.isFinite(heldAt) && !finishing) {
      finishing = true;
      // Over a picture the last frame keeps being drawn while the sheet lifts, so it leaves whole.
      if (exit === 'through') {
        stopped = true;
        dropFrame(frame);
      }
      on.finish(exit);
    }
  }

  /** Keep count of late frames. When there are too many, draw coarser, and say so. */
  function keepUp(gapMs) {
    tally.frames += 1;
    if (tally.frames <= 12) {
      // The screen's own beat: the middle one of the first gaps. Not the shortest. A frame that
      // comes late is followed by one that comes early, and a beat read from that early one
      // makes a browser that is held to thirty frames a second (a laptop or a phone saving
      // its battery) look as if it were falling behind at every frame.
      if (tally.frames > 2) tally.early.push(gapMs);
      if (tally.frames === 12) tally.beat = tally.early.sort((a, b) => a - b)[tally.early.length >> 1];
      return false;
    }
    // No device is asked for more than sixty frames a second, and a steady thirty is not late.
    const beat = Math.min(Math.max(tally.beat, 16.7), 22);
    const late = gapMs > beat * 1.6 + 2;
    if (late) tally.late += 1;
    if (gapMs > tally.worst && gapMs < 1000) tally.worst = gapMs;
    tally.recent.push(late ? 1 : 0);
    if (tally.recent.length > 24) tally.recent.shift();
    if (tally.cooling > 0) tally.cooling -= 1;
    else if (coarser < STEPS.length - 1 && tally.recent.length === 24 && tally.recent.reduce((sum, v) => sum + v, 0) >= 8) {
      coarser += 1;
      tally.recent = [];
      tally.cooling = 30;
      measure();
      return true;
    }
    return false;
  }

  function dropWorlds() {
    abort.abort();
    worlds.forEach(closeWorld);
    worlds = [];
    pending = null;
    exit = 'through';
    schedule();
  }

  function closeWorld(world) {
    try {
      world.backdrop?.close();
      for (const layer of [...world.behind, ...world.front]) layer.picture.close();
    } catch {
      // Memory is given back as far as it can be.
    }
  }

  /* ---- getting ready ---------------------------------------------------------------------------- */

  async function loadWorlds() {
    const signal = abort.signal;
    const side = Math.max(W, H) * q;
    const opened = await Promise.all(
      plan.worlds.map(async (spec) => {
        const world = {
          focus: spec.focus || [0.5, 0.5],
          colour: spec.colour || null,
          flat: !(spec.layers && spec.layers.length) && !spec.door,
          door: spec.door ? doorPath(spec.door) : null,
          behind: [],
          front: [],
          backdrop: null,
          z: 0,
        };
        const jobs = [];
        if (spec.video) jobs.push(openFilm(spec, side * 1.6, signal).then((picture) => (world.backdrop = picture)));
        else if (spec.image) jobs.push(openPicture(spec.image, side * 1.6, signal).then((picture) => (world.backdrop = picture)));
        for (const item of spec.layers || []) {
          const w = item.w || 30;
          jobs.push(
            openPicture(item.image, ((Math.min(W, H) * q * w) / 100) * 2.5, signal).then((picture) => {
              const layer = { picture, x: item.x || 0, y: item.y || 0, w, depth: item.depth || 0, turn: item.turn || 0, flip: !!item.flip };
              (layer.depth > 0 ? world.behind : world.front).push(layer);
            }),
          );
        }
        try {
          await Promise.all(jobs);
        } catch (error) {
          closeWorld(world);
          throw error;
        }
        // Farthest first, so nearer things lie over farther ones.
        world.behind.sort((a, b) => b.depth - a.depth);
        world.front.sort((a, b) => b.depth - a.depth);
        return world;
      }),
    );
    if (signal.aborted || stopped) {
      opened.forEach(closeWorld);
      return;
    }
    worlds = opened;
    [sheetCanvas, sheetCtx] = makeCanvas(canvas.width, canvas.height);
    exit = plan.exit === 'fade' ? 'fade' : 'lift';
    warmed = false;
    pending = null;
    schedule();
  }

  /** A doorway, in the world's own units (100 to the shorter side of the screen), round its middle. */
  function doorPath(door) {
    const path = new Path2D();
    const { x = 0, y = 0, w = 30, h = 30 } = door;
    if (door.d) path.addPath(new Path2D(door.d));
    else if (door.shape === 'ellipse') path.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if (door.r && path.roundRect) path.roundRect(x - w / 2, y - h / 2, w, h, door.r);
    else path.rect(x - w / 2, y - h / 2, w, h);
    return path;
  }

  async function begin() {
    const flying = plan.worlds.length > 0 && plan.exit !== 'through';
    // An end card needs pictures to come back out of. Without them the line under the wordmark says it.
    const ending = flying && plan.card && plan.card.text ? { ...plan.wordmark, paths: null, viewBox: null, ...plan.card, line: plan.card.line ? { family: plan.line && plan.line.family, ...(typeof plan.card.line === 'string' ? { text: plan.card.line } : plan.card.line) } : null } : null;
    const titles = [{ ...plan.wordmark, line: plan.line }, ending].filter(Boolean);
    // Titles are drawn in the page's own fonts, so those are waited for, a little.
    const faces = titles.filter((spec) => !spec.paths).map((spec) => document.fonts.load(fontOf(spec, REF), spec.text));
    try {
      await Promise.race([Promise.all(faces), new Promise((ok) => window.setTimeout(ok, 2500))]);
    } catch {
      // They are drawn in whatever the browser has.
    }
    if (stopped) return;
    name = makeTitle(titles[0], plan.through);
    if (ending) card = makeTitle(ending, plan.card.through);
    schedule();
    measure();
    if (flying) {
      pending = loadWorlds().catch(() => {
        // A picture that does not come leaves the whole flight out: better none than one with a hole.
        if (!stopped && pending) dropWorlds();
      });
    }
    frame = nextFrame(tick);
  }

  // A canvas can be taken away by the browser (a tab left in the background, a driver reset).
  // It is asked for back by doing nothing; if it is not back soon, the intro ends.
  const onLost = () => {
    lost = window.setTimeout(() => on.fail(), 1500);
  };
  const onBack = () => {
    window.clearTimeout(lost);
    lost = 0;
    if (name) measure();
  };
  canvas.addEventListener('contextlost', onLost);
  canvas.addEventListener('contextrestored', onBack);

  begin().catch(() => on.fail());

  return {
    /** Stop drawing and fetching. What is on the canvas stays. */
    halt() {
      stopped = true;
      dropFrame(frame);
      window.clearTimeout(lost);
      abort.abort();
    },
    /** Stop, and give back the memory. */
    free() {
      if (freed) return;
      freed = true;
      this.halt();
      canvas.removeEventListener('contextlost', onLost);
      canvas.removeEventListener('contextrestored', onBack);
      worlds.forEach(closeWorld);
      worlds = [];
      const kept = [canvas, sheetCanvas, small && small[0]];
      for (const title of [name, card]) if (title) kept.push(title.ink, title.aura, title.halo, ...title.soft.map((pair) => pair[0]));
      for (const one of kept) if (one) one.width = one.height = 0;
    },
    resize() {
      if (stopped || !name || (sheet.clientWidth === W && sheet.clientHeight === H)) return;
      try {
        measure();
        draw(t);
      } catch {
        on.fail();
      }
    },
    stats() {
      const entered = name ? name.mark.glyphs[name.into] : null;
      return { frames: tally.frames, late: tally.late, worstMs: Math.round(tally.worst), startMs: Math.round(tally.first), coarser, scale: Number(q.toFixed(2)), length: beats ? Number(beats.end.toFixed(2)) : 0, through: entered ? entered.text || '' : '', piece: name ? name.into : 0 };
    },
  };
}
