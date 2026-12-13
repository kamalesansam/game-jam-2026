// Sky's outro, from Tanu's branch tx4nu-dev (src/ending-main.js there), played after the ending's title (/outro.html).
// Its own copies of the engine files and assets (src/outro/, public/outro/) so main's code is untouched.
// The ending, after the last level (the studio): /ending.html
// 1. A card tells the player they did well (it also covers the loading).
// 2. A short story in the studio. Everyone Sam and Tanu saved tonight has come up: Grace, Joel, Frank, Claire and the
//    four strangers from the skywalk. One after another they walk over, thank the two of them and smile: a hand on the
//    heart, a handshake, a touch of the cap, palms together. Sam and Tanu answer, and everyone turns to us and waves.
// 3. The picture goes slowly to black.
// 4. "Fin", with two choices: Play again (level 1) or Main lobby (the home screen).
// Space, Enter or Escape skips straight to "Fin". ?fast runs the story four times as fast, without sound (for checking).
import * as THREE from 'three';
import { makePost } from './engine/post.js';
import { loadRoom } from './engine/room.js';
import { addRoomFx, roomLook } from './rooms/fx.js';
import { makePlay } from './play.js';
import { Actor } from './engine/actor.js';
import { loadPerson } from './engine/people.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB } from './engine/assets.js';
import { keepBind } from './engine/natural.js';
import { sound } from './engine/sound.js';
import { music } from './engine/music.js';
import { contactShadows, applyLook as roomLookFor } from './levels/look.js';
import { voiceKey } from './story/voice-key.js';

const q = new URLSearchParams(location.search);
const FAST = q.has('fast');
const RATE = FAST ? 4 : 1;
const CARD = FAST ? 1 : 5;        // seconds the "you did well" card stays, at least
const FADE = FAST ? 2 : 5.5;      // seconds the picture takes to go black
const AGAIN = '/skywalk.html?play', LOBBY = '/';
// Where everyone is, on the studio's open floor (x east, z south). Sam and Tanu stand side by side near the bar and
// face east. The saved wait by the lift at the east end. Each walks over, stops in front of the two of them to say
// thank you, then goes round to a place behind them, so that by the end everyone stands together, facing us.
const LEAD = { sam: [-3.0, 2.4], tanu: [-3.0, 1.7] };
const M = { x: -3.0, z: 2.05 };   // between the two leads
const VIA = [0.1, 2.8];           // the way across: along the south side, clear of the sofa
const PACE = 1.3;                 // metres a second, a calm walk
// from: where they wait. via: their own way across (the four strangers walk over side by side). thanks: where they
// stop to say it. out: the way round. spot: their place at the end.
const CAST = [
  { id: 'stranger_technician', name: 'Technician', from: [1.5, 2.3], via: [-0.1, 2.3], thanks: [-1.2, 1.2], out: [[-2.55, 0.85], [-3.6, 0.8]], spot: [-4.2, 1.15], hands: 'waveL' },
  { id: 'stranger_office', name: 'Mira', from: [1.9, 2.75], via: [0.1, 2.65], thanks: [-1.25, 1.78], out: [[-2.55, 0.85], [-3.6, 0.8], [-4.3, 1.35]], spot: [-4.2, 2.2], hands: 'heart' },
  { id: 'stranger_cleaner', name: 'Ruth', from: [1.5, 3.15], via: [0.1, 3.0], thanks: [-1.25, 2.36], out: [[-2.55, 3.3], [-3.6, 3.35]], spot: [-4.2, 2.95], hands: 'heart' },
  { id: 'stranger_courier', name: 'Courier', from: [2.0, 3.55], via: [0.2, 3.35], thanks: [-1.2, 2.94], out: [[-2.55, 3.3], [-3.6, 3.45]], spot: [-4.2, 3.7], hands: 'wave' },
  { id: 'grace', name: 'Grace', from: [2.9, 2.4], thanks: [-1.75, 1.95], out: [], spot: [-2.9, 0.6], hands: 'heart' },
  { id: 'joel', name: 'Joel', from: [3.1, 3.1], thanks: [-2.28, 2.4], out: [[-2.55, 3.3]], spot: [-3.55, 3.75], hands: 'shake' },
  { id: 'frank', name: 'Frank', from: [3.8, 2.6], thanks: [-1.75, 1.95], out: [[-2.5, 1.15]], spot: [-3.45, 1.1], hands: 'cap' },
  { id: 'claire', name: 'Claire', from: [4.0, 3.3], thanks: [-1.75, 1.95], out: [], spot: [-2.9, 3.5], hands: 'bow' },
];
// What is said, and when (seconds on the story clock; dur is the length of the voice clip, public/voices/<who>/).
// Each one arrives a moment before their line and moves on a moment after it; the next comes once the way is clear.
const LINES = [
  { who: 'stranger_office', at: 5.3, dur: 4.95, text: 'We are the four from the skywalk. Thank you, both of you.' },
  { who: 'grace', at: 12.35, dur: 3.2, text: 'I get to go home tonight, because of you two. Thank you.' },
  { who: 'joel', at: 17.15, dur: 3.35, text: 'That bar had my name on it. You saved my life.' },
  { who: 'frank', at: 22.1, dur: 4.6, text: 'Thirty years of night shifts, and nobody ever looked out for me. Thank you.' },
  { who: 'claire', at: 28.3, dur: 3.4, text: 'I never even looked up. You did. Thank you, both of you.' },
  { who: 'sam', at: 32.7, dur: 2.2, text: 'We only moved a few small things.' },
  { who: 'tanu', at: 35.3, dur: 1.7, text: 'Small things were all it took.' },
];
const TURN_AT = 1.6;     // Sam and Tanu turn to the people coming over
const CAST_AT = 4;       // from here their smiles grow
const LEADS_AT = 32.2;   // the two of them answer
const END_AT = 37.6;     // everyone looks at us
const SCENE = 43.0;      // the fade begins
const SHOTS = [[0, 'wide'], [4.5, 'four'], [11.5, 'grace'], [16.6, 'shake'], [21.5, 'frank'], [27.7, 'claire'], [LEADS_AT, 'leads'], [END_AT, 'all']];
const CAPTIONS = [
  [0.8, 4.4, 'Midnight. Everyone they pulled back from tonight has come up to the studio.'],
  [END_AT + 0.8, SCENE - 0.2, 'Eight people went home tonight. It took nothing but small things.'],
];
const JAW = 0.07;        // how far the jaw opens on a spoken syllable (radians)

// ------------------------------------------------------------ the words on screen (red, black and silver)
const css = document.createElement('style');
css.textContent = `
  /* the game's gothic face (the same file the title intro uses: UnifrakturCook Bold, SIL Open Font License 1.1) for the big words; small text stays plain so it reads at a glance */
  @font-face { font-family: "UnifrakturCook"; src: url("/fonts/unifraktur-cook-700.woff2") format("woff2"); font-weight: 700; font-display: block; }
  #end-black { position: fixed; inset: 0; background: #070606; opacity: 1; z-index: 10; pointer-events: none; }
  #end-card, #end-fin { position: fixed; inset: 0; z-index: 12; display: grid; place-content: center; text-align: center; padding: 6vh 8vw; box-sizing: border-box; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); color: #e6e6e6; transition: opacity 1.4s ease; }
  #end-card .k, #end-fin .k { margin: 0 0 1.6vh; color: #d02a32; font-size: clamp(0.8rem, 1.3vw, 1rem); font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; }
  #end-card .k { margin: 0 0 1vh; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(1.5rem, 2.8vw, 2.4rem); letter-spacing: 0.02em; text-transform: none; }
  #end-card h1 { margin: 0; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(3.2rem, 8vw, 6rem); font-weight: 700; line-height: 1.05; letter-spacing: 0.01em; color: #e9e9e9; }
  #end-card .s { margin: 3vh auto 0; max-width: 34em; font-size: clamp(1rem, 1.7vw, 1.25rem); line-height: 1.5; color: #b8b8b8; }
  #end-card .w { margin: 5vh 0 0; font-size: 0.9rem; color: #858585; min-height: 1.3em; }
  #end-cap { position: fixed; left: 0; right: 0; bottom: 9vh; z-index: 5; margin: 0; padding: 0 10vw; text-align: center; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); font-size: clamp(1.05rem, 1.9vw, 1.45rem); line-height: 1.45; color: #ececec; text-shadow: 0 2px 14px #000, 0 0 3px #000; opacity: 0; transition: opacity 0.9s ease; pointer-events: none; }
  #end-cap b { display: block; margin: 0 0 0.35em; color: #d02a32; font-size: 0.62em; font-weight: 700; letter-spacing: 0.28em; text-transform: uppercase; }
  #end-skip { position: fixed; right: 3vw; bottom: 4vh; z-index: 13; margin: 0; font-family: var(--font-ui, "Segoe UI", Arial, sans-serif); font-size: 0.8rem; letter-spacing: 0.08em; color: #858585; pointer-events: none; }
  #end-fin { opacity: 0; }
  #end-fin[hidden], #end-card[hidden], #end-skip[hidden] { display: none; }
  #end-fin h2 { margin: 0; font-family: "UnifrakturCook", Georgia, "Times New Roman", serif; font-size: clamp(5.5rem, 16vw, 12rem); font-weight: 700; letter-spacing: 0.02em; color: #dcdcdc; line-height: 1; }
  #end-fin .row { display: flex; gap: 2.2vw; justify-content: center; margin: 6vh 0 0; flex-wrap: wrap; }
  #end-fin button { font: inherit; font-size: clamp(1rem, 1.5vw, 1.15rem); font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; padding: 0.95em 2.2em; border-radius: 2px; cursor: pointer; transition: background 0.15s, color 0.15s, border-color 0.15s; }
  #end-fin #again { background: #d02a32; color: #fff; border: 1px solid #d02a32; }
  #end-fin #again:hover, #end-fin #again:focus-visible { background: #e8404a; border-color: #e8404a; outline: none; }
  #end-fin #lobby { background: transparent; color: #dcdcdc; border: 1px solid #8a8a8a; }
  #end-fin #lobby:hover, #end-fin #lobby:focus-visible { background: #dcdcdc; color: #070606; border-color: #dcdcdc; outline: none; }
  #end-fin .h { margin: 3.4vh 0 0; font-size: 0.85rem; color: #858585; }
`;
document.head.append(css);
const el = (tag, id, html) => { const e = document.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; document.body.append(e); return e; };
const black = el('div', 'end-black');
const card = el('div', 'end-card', '<p class="k">By a Thread</p><h1>You did well.</h1><p class="s">Eight people went home tonight. Not one of them knows how close it was.</p><p class="w"></p>');
const cap = el('p', 'end-cap');
const skipHint = el('p', 'end-skip', 'Space skips');
const fin = el('div', 'end-fin', '<h2>Fin</h2><div class="row"><button id="again" type="button">Play again</button><button id="lobby" type="button">Main lobby</button></div><p class="h">Thank you for playing By a Thread.</p>');
fin.hidden = true;
const wait = card.querySelector('.w');
document.getElementById('again').addEventListener('click', () => location.assign(AGAIN));
document.getElementById('lobby').addEventListener('click', () => location.assign(LOBBY));

// ------------------------------------------------------------ the room
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x15110e, 0.06);
const camera = new THREE.PerspectiveCamera(54, 1, 0.05, 120);

const state = { phase: 'card', t: 0, ready: false, cardT: 0 };   // card -> scene -> fade -> fin
let total = 1 + CAST.length + 1, loaded = 0;
const step = (label) => { loaded += 1; wait.textContent = state.ready ? '' : `${label} ${Math.min(loaded, total)} of ${total}`; };

// The eight saved people come from light copies of their files (public/characters/ending: the same bodies and
// clips, with the pictures on them made smaller ahead of time), so the page does not read and unpack two hundred
// megabytes before the story can open. All eight load together, once the room is in (the room's own pictures come
// first: on a full graphics card it is the room that must not fail). A copy that is missing falls back to the full file.
const sheet = fetch('/outro/characters/characters.json').then((r) => r.json());
async function lightPerson(id) {
  try {
    const [list, gltf] = await Promise.all([sheet, loadGLB(`/outro/characters/ending/${id}.glb`)]);
    const entry = list[id] || {}, model = SkeletonUtils.clone(gltf.scene);
    keepBind(model);
    model.userData.natural = !!entry.natural;
    model.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = true; m.frustumCulled = false;
      m.material = m.material.clone(); m.material.envMapIntensity = 0.5;
    });
    const clips = {};
    for (const c of gltf.animations) clips[c.name] = c;
    return { id, model, clips, height: entry.height || 1.75 };
  } catch { return loadPerson(id); }
}

const room = await loadRoom('studio', renderer, () => {});
roomLook(room, { renderer, scene });
const fx = addRoomFx(room);
scene.add(room.group);

room.data.spots = { ...(room.data.spots || {}), start_a: [LEAD.sam[0], 0, LEAD.sam[1]], start_b: [LEAD.tanu[0], 0, LEAD.tanu[1]] };

const post = makePost(renderer, scene, camera, {});
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); post.setSize(w, h, dpr);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const play = await makePlay({ canvas, camera, room, scene });
roomLookFor({ renderer, scene, post, room }, {});
step('Bringing everyone together:');
const early = new Map(CAST.map((c) => [c.id, lightPerson(c.id)]));

// ------------------------------------------------------------ the people
// Ten people at once: the big skin textures are made smaller before they ever reach the graphics card.
const MAX_TEX = 1536, small = new WeakSet();
async function shrink(model) {
  const jobs = [];
  model.traverse((m) => {
    if (!m.isMesh) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const tex = m.material[k], img = tex && tex.image;
      if (!img || small.has(tex) || !img.width || Math.max(img.width, img.height) <= MAX_TEX || typeof createImageBitmap !== 'function') continue;
      small.add(tex);
      const s = MAX_TEX / Math.max(img.width, img.height);
      jobs.push(createImageBitmap(img, { resizeWidth: Math.round(img.width * s), resizeHeight: Math.round(img.height * s), resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        .then((bm) => { if (tex.image === img) { tex.image = bm; tex.needsUpdate = true; if (img.close) img.close(); } else bm.close(); })
        .catch(() => { /* this texture stays at its own size */ }));
    }
  });
  await Promise.all(jobs);
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const ramp = (t, a, b) => ease((t - a) / (b - a));                       // 0 before a, 1 after b, smooth between
const hold = (t, a, b, edge = 0.6) => ramp(t, a, a + edge) * (1 - ramp(t, b - edge, b));   // up at a, down by b
const V = () => new THREE.Vector3();
const BONES = {
  s1: 'Bip01_Spine1', s2: 'Bip01_Spine2', neck: 'Bip01_Neck', head: 'Bip01_Head',
  uar: 'Bip01_R_UpperArm', far: 'Bip01_R_Forearm', har: 'Bip01_R_Hand', mr: 'Bip01_R_Finger2', ir: 'Bip01_R_Finger1', pr: 'Bip01_R_Finger4',
  ual: 'Bip01_L_UpperArm', fal: 'Bip01_L_Forearm', hal: 'Bip01_L_Hand', ml: 'Bip01_L_Finger2', il: 'Bip01_L_Finger1', pl: 'Bip01_L_Finger4',
  mcl: 'Bip01_LMouthCorner', mcr: 'Bip01_RMouthCorner', ckl: 'Bip01_LCheek', ckr: 'Bip01_RCheek',
  lul: 'Bip01_LUpperlip', lur: 'Bip01_RUpperlip', ebl: 'Bip01_LEyeBlinkBottom', ebr: 'Bip01_REyeBlinkBottom',
  etl: 'Bip01_LEyeBlinkTop', etr: 'Bip01_REyeBlinkTop', jaw: 'Bip01_MJaw',
};
const people = [], cast = {};
// Sam's hands are one piece with his forearms: none of his skin follows the hand or finger bones (his arms are also
// shorter than his skeleton's, so the hand bone sits at his fingertips). Turning a hand bone moves nothing, and the
// palm goes wherever the forearm bone takes it. Where that is so, measure the hand from the skin itself, as it was
// bound: which way the fingers run and where the thumb is, seen from the forearm bone. The forearm bone can then be
// turned until the hand points and faces the way a gesture needs. Hands that follow their own bones give null.
function oneHand(a, S) {
  let body = null, most = 0, follows = 0;
  const mine = new RegExp(`^Bip01_${S}_(Hand|Finger)`);
  a.root.traverse((o) => {
    if (!o.isSkinnedMesh || follows) return;
    const bones = o.skeleton.bones, fore = bones.findIndex((x) => x.name === `Bip01_${S}_Forearm`);
    if (fore < 0) return;
    const set = new Set(); bones.forEach((x, i) => { if (mine.test(x.name)) set.add(i); });
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    let n = 0;
    for (let i = 0; i < si.count && !follows; i++) for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k), b = si.getComponent(i, k);
      if (w > 0.3 && set.has(b)) { follows = 1; break; }
      if (w > 0.5 && b === fore) n++;
    }
    if (n > most) { most = n; body = { o, fore }; }
  });
  if (follows || !body || most < 50) return null;
  // the skin on the forearm bone, seen from that bone (its origin is the elbow): the far end of it is the hand
  const { o, fore } = body, inv = o.skeleton.boneInverses[fore];
  const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
  const pts = []; let far = 0;
  for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.5 && si.getComponent(i, k) === fore) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv);
    pts.push(v); far = Math.max(far, v.length()); break;
  }
  const mean = (lo, hi) => { const c = new THREE.Vector3(); let n = 0; for (const v of pts) { const d = v.length() / far; if (d >= lo && d <= hi) { c.add(v); n++; } } return n ? c.divideScalar(n) : null; };
  const tip = mean(0.93, 1), wrist = mean(0.55, 0.7);
  if (!tip || !wrist) return null;
  const fingers = tip.sub(wrist).normalize();
  // bound with the arms hanging and the thumbs to the front (the model faces +z)
  const across = new THREE.Vector3(0, 0, 1).transformDirection(inv);
  across.addScaledVector(fingers, -across.dot(fingers)).normalize();
  return { fingers, across };
}
// ---- an ordinary pair of hands for someone whose own are one piece with the forearm (Sam)
// Sam's own hands are about 7 cm long and sit mostly inside his long sleeves, with a spiked glove rim around them: fine
// hanging at his side, but held up to wave or held out to shake they read as a stump. For this page he gets a pair of
// ordinary hands: the hand of one of the other people here (cut from their skin where it follows the hand and finger
// bones, with its own copy of those bones, so the fingers can curl), set at the end of his sleeve. It is placed every
// frame from the forearm, so nothing has to twist the sleeve to turn the palm. His own little hand is folded away
// inside the sleeve. If any step fails he keeps what he had.
function bodyOf(a, S) {
  let body = null, most = 0;
  a.root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const fore = o.skeleton.bones.findIndex((x) => x.name === `Bip01_${S}_Forearm`); if (fore < 0) return;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight; let n = 0;
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.5 && si.getComponent(i, k) === fore) { n++; break; }
    if (n > most) { most = n; body = { o, fore }; }
  });
  return body;
}
// the piece of skin that is the hand: the largest piece, joined edge to edge, that follows nothing but the forearm
function islandOf(o, fore) {
  const g = o.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index;
  if (!idx) return null;
  const N = pos.count, rep = new Int32Array(N), seen = new Map(), par = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`, j = seen.get(k);
    if (j === undefined) { seen.set(k, i); rep[i] = i; } else rep[i] = j;
    par[i] = i;
  }
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < idx.count; t += 3) { const a = find(rep[idx.getX(t)]); par[find(rep[idx.getX(t + 1)])] = a; par[find(rep[idx.getX(t + 2)])] = a; }
  const all = new Map(), on = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === fore) w += sw.getComponent(i, k);
    if (w > 0.5) on[i] = 1;
    const c = find(rep[i]); let st = all.get(c); if (!st) all.set(c, st = { n: 0, f: 0 }); st.n++; if (w > 0.5) st.f++;
  }
  let best = -1, most = 0; for (const [c, st] of all) if (st.f > 0.9 * st.n && st.n > most) { most = st.n; best = c; }
  if (best < 0 || most < 200) return null;
  const list = []; for (let i = 0; i < N; i++) if (find(rep[i]) === best) list.push(i);
  return { list, on };
}
const HAND_TINT = [0.67, 0.54, 0.45];   // the lender's skin is lighter than Sam's
function newHand(p, S, donor) {
  const rig = S === 'R' ? p.rigid.r : p.rigid.l, body = bodyOf(p.a, S);
  if (!rig || !body || !donor) return null;
  const { o, fore } = body, isl = islandOf(o, fore);
  if (!isl) return null;
  // ---- the lender's hand: the skin that follows the hand and finger bones, and a copy of those bones as they were bound
  const mine = new RegExp(`^Bip01_${S}_(Hand|Finger)`);
  let from = null;
  donor.a.root.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    const set = new Set(); m.skeleton.bones.forEach((x, i) => { if (mine.test(x.name)) set.add(i); }); if (!set.size) return;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, keep = new Uint8Array(si.count); let n = 0;
    for (let i = 0; i < si.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (set.has(si.getComponent(i, k))) w += sw.getComponent(i, k); if (w > 0.5) { keep[i] = 1; n++; } }
    if (n > 60 && (!from || n > from.n)) from = { m, set, keep, n };
  });
  if (!from || !from.m.geometry.index) return null;
  const dm = from.m, dg = dm.geometry, dsk = dm.skeleton, di = dg.index;
  const hi = dsk.bones.findIndex((x) => x.name === `Bip01_${S}_Hand`); if (hi < 0) return null;
  const root = dsk.bones[hi].clone(true), nb = [], old = [];
  root.traverse((x) => { const i = dsk.bones.findIndex((y) => y.name === x.name); if (x.isBone && i >= 0) { nb.push(x); old.push(i); } });
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
  nb.forEach((x, i) => {
    if (x === root) { x.position.set(0, 0, 0); x.quaternion.identity(); x.scale.set(1, 1, 1); return; }
    const pi = dsk.bones.findIndex((y) => y.name === x.parent.name);
    m1.copy(dsk.boneInverses[pi]).multiply(m2.copy(dsk.boneInverses[old[i]]).invert()).decompose(x.position, x.quaternion, x.scale);
    x.userData.rest = x.quaternion.clone();
  });
  const map = new Map(old.map((x, i) => [x, i])), used = new Map(), order = [], tri = [];
  for (let t = 0; t < di.count; t += 3) {
    const a = di.getX(t), b = di.getX(t + 1), c = di.getX(t + 2);
    if (!from.keep[a] || !from.keep[b] || !from.keep[c]) continue;
    for (const v of [a, b, c]) { if (!used.has(v)) { used.set(v, order.length); order.push(v); } tri.push(used.get(v)); }
  }
  if (order.length < 60) return null;
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'tangent']) {
    const src = dg.attributes[name]; if (!src) continue;
    const arr = new Float32Array(order.length * src.itemSize);
    order.forEach((v, i) => { for (let k = 0; k < src.itemSize; k++) arr[i * src.itemSize + k] = src.getComponent(v, k); });
    geo.setAttribute(name, new THREE.BufferAttribute(arr, src.itemSize));
  }
  const dsi = dg.attributes.skinIndex, dsw = dg.attributes.skinWeight, ji = new Uint16Array(order.length * 4), jw = new Float32Array(order.length * 4);
  order.forEach((v, i) => { for (let k = 0; k < 4; k++) { ji[i * 4 + k] = map.get(dsi.getComponent(v, k)) ?? 0; jw[i * 4 + k] = dsw.getComponent(v, k); } });   // what followed the forearm follows the wrist
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(ji, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(jw, 4));
  geo.setIndex(tri);
  const mat = dm.material.clone(); mat.color.setRGB(...HAND_TINT);
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.name = `hand_${S}`; mesh.castShadow = true; mesh.frustumCulled = false;
  const holder = new THREE.Group(); holder.name = `wrist_${S}`; holder.add(root);
  holder.scale.setScalar(dsk.bones[hi].getWorldScale(new THREE.Vector3()).x * (p.a.height || 1.75) / (donor.a.height || 1.8));
  mesh.bind(new THREE.Skeleton(nb, old.map((x) => dsk.boneInverses[x].clone())), dm.bindMatrix);
  // which way that hand's fingers run and where its thumb side is, seen from its wrist
  const at = (n) => nb.find((x) => x.name === `Bip01_${S}_Finger${n}`);
  if (!at(1) || !at(2) || !at(4) || at(2).parent !== root) return null;
  const fl = at(2).position.clone().normalize(), al = at(1).position.clone().sub(at(4).position);
  al.addScaledVector(fl, -al.dot(fl)).normalize();
  const local = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fl, al, new THREE.Vector3().crossVectors(fl, al))).invert();
  // ---- his own arm: where the sleeve ends, and his little hand folded away up the sleeve
  const inv = o.skeleton.boneInverses[fore], pos = o.geometry.attributes.position, v = new THREE.Vector3(), mine2 = new Set(isl.list);
  const P = (i) => v.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv);
  let far = 0, near = Infinity, cuff = 0;
  for (const i of isl.list) { const d = P(i).length(); far = Math.max(far, d); near = Math.min(near, d); }
  for (let i = 0; i < pos.count; i++) if (isl.on[i] && !mine2.has(i)) cuff = Math.max(cuff, P(i).length());
  cuff = Math.min(Math.max(cuff, near + 0.3 * (far - near)), far);
  const anchor = new THREE.Vector3(), tuck = new THREE.Vector3(); let na = 0, nt = 0;
  for (const i of isl.list) {
    const d = P(i).length();
    if (d > cuff - 0.14 * far && d < cuff - 0.05 * far) { anchor.add(v); na++; }
    if (d < near + 0.2 * (far - near)) { tuck.x += pos.getX(i); tuck.y += pos.getY(i); tuck.z += pos.getZ(i); nt++; }
  }
  if (!na || !nt) return null;
  anchor.divideScalar(na); tuck.divideScalar(nt);
  o.geometry = o.geometry.clone();
  const mp = o.geometry.attributes.position;
  for (const i of isl.list) mp.setXYZ(i, tuck.x, tuck.y, tuck.z);
  mp.needsUpdate = true;
  scene.add(holder); p.a.root.add(mesh);
  const fingers = [1, 2, 3, 4].flatMap((n) => ['', '1', '2'].map((k) => at(`${n}${k}`)).filter(Boolean));
  return { S, mesh, holder, root, fore: o.skeleton.bones[fore], rig, anchor, al, local, fingers, palm: 0.7 * at(2).position.length() * holder.scale.x, F: new THREE.Vector3(), T: new THREE.Vector3(), w: 0, curl: 0 };
}
function person(a, lead) {
  const b = {}, byName = {};
  a.root.traverse((o) => { if (o.isBone) byName[o.name] = o; });
  for (const [k, n] of Object.entries(BONES)) if (byName[n]) b[k] = byName[n];
  // where each face bone rests, so a smile is always laid over the same face
  const rest = {};
  for (const k of ['mcl', 'mcr', 'ckl', 'ckr', 'lul', 'lur', 'ebl', 'ebr', 'etl', 'etr']) if (b[k]) rest[k] = b[k].position.clone();
  if (a.look) a.look.ph.idle = Math.random();   // nobody breathes in step
  const p = { a, b, rest, lead, id: a.id, yaw: 0, pitch: 0, smile: 0, blink: 2 + Math.random() * 3, ph: Math.random() * 6.28, spot: null, thanks: null, in: null, out: null, line: null, hands: '' };
  p.fingers = [1, 2, 3, 4].flatMap((n) => ['', '1', '2'].map((k) => byName[`Bip01_R_Finger${n}${k}`]).filter(Boolean));   // right hand, knuckle to tip
  p.rigid = { r: oneHand(a, 'R'), l: oneHand(a, 'L') };
  people.push(p); cast[a.id] = p; return p;
}
const NO_PROPS = { stranger_office: /^(laptop_bag|phone)/ };
async function bring(id, at, facing, lead = false) {
  const a = new Actor(id, play.physics, at[0], at[1]);
  const p = await (early.get(id) || loadPerson(id));
  // what she carried on the skywalk stays downstairs: the laptop bag hung beside Mira like a floating grey slab
  if (NO_PROPS[id]) p.model.traverse((o) => { if (NO_PROPS[id].test(o.name)) o.visible = false; });
  await shrink(p.model);
  a.setModel(p.model, p.clips, p.height); a.id = p.id;
  a.teleport(at[0], at[1], facing);
  scene.add(a.root); play.actors.push(a);
  return person(a, lead);
}
const EAST = Math.PI / 2, WEST = -Math.PI / 2;
const lenOf = (path) => { let d = 0; for (let i = 0; i < path.length - 1; i++) d += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]); return d; };
for (const c of CAST) {
  const p = await bring(c.id, c.from, WEST);
  p.name = c.name; p.hands = c.hands; p.spot = c.spot; p.thanks = c.thanks;
  // two walks: over to say thank you, then round to a place behind
  p.in = { path: [c.from, c.via || VIA, c.thanks] }; p.out = { path: [c.thanks, ...c.out, c.spot] };
  for (const leg of [p.in, p.out]) { leg.len = lenOf(leg.path); leg.dur = leg.len / PACE + 0.55; }
  step('Bringing everyone together:');
}
// the two leads, side by side: Sam nearer the camera, Tanu beyond him
await shrink(play.player.model);
{
  const first = play.player.id === 'tanu' ? 'tanu' : 'sam', other = first === 'sam' ? 'tanu' : 'sam';
  play.player.teleport(LEAD[first][0], LEAD[first][1], first === 'sam' ? Math.PI : 0);
  const a = person(play.player, true); a.name = first === 'sam' ? 'Sam' : 'Sky';
  const b = await bring(other, LEAD[other], other === 'sam' ? Math.PI : 0, true); b.name = other === 'sam' ? 'Sam' : 'Sky';
}
step('Bringing everyone together:');
const sam = cast.sam, tanu = cast.tanu;
for (const p of people) {
  if (!p.rigid.r && !p.rigid.l) continue;
  const lender = cast.frank || cast.stranger_courier;
  p.graft = {};
  for (const S of ['R', 'L']) { try { p.graft[S.toLowerCase()] = newHand(p, S, lender); } catch (err) { console.warn('[ending] no new hand', S, err); p.graft[S.toLowerCase()] = null; } }
}

// when each one sets off: to reach the two of them just before their line, and to move on just after it.
// The four strangers come over together, and Mira speaks for them.
{
  const mira = LINES.find((l) => l.who === 'stranger_office');
  for (const l of LINES) { const p = cast[l.who]; if (p && !p.lead) { p.line = l; p.in.at = l.at - 0.35 - p.in.dur; p.out.at = l.at + l.dur + 0.35; } }
  ['stranger_technician', 'stranger_cleaner', 'stranger_courier'].forEach((id, i) => {
    const p = cast[id]; p.line = null;
    p.in.at = mira.at - 0.35 - p.in.dur + [-0.4, 0.3, 0.7][i]; p.out.at = mira.at + mira.dur + 0.35 + [0.9, 0.1, 0.9][i];
  });
}
const mira = cast.stranger_office;

// light for faces: the room's own light is baked, so the people get their own. The saved face west and the leads face
// east, so one warm key comes from each side, with a cool rim from behind the saved and a little fill at the camera.
const keyW = new THREE.SpotLight(0xffdcb8, 24, 14, 0.85, 0.7, 1.5);
keyW.position.set(-4.7, 3.3, 3.4); keyW.target.position.set(-1.6, 1.3, 2.0); scene.add(keyW, keyW.target);
const keyE = new THREE.SpotLight(0xffe4c8, 32, 14, 0.9, 0.7, 1.5);
keyE.position.set(-0.5, 3.3, 3.2); keyE.target.position.set(-3.4, 1.3, 2.05); scene.add(keyE, keyE.target);
const rim = new THREE.SpotLight(0x9cc4ff, 30, 12, 0.9, 0.7, 1.5);
rim.position.set(-5.1, 3.3, 0.7); rim.target.position.set(-3.2, 1.4, 2.05); scene.add(rim, rim.target);
const fill = new THREE.PointLight(0xffe6cf, 1.5, 8, 2); scene.add(fill);
scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x2a2622, 0.95));
const shade = contactShadows(play.actors, scene, { floorY: 0.04, strength: 1 });

// ------------------------------------------------------------ moving a body (laid over the idle or walking pose, every frame)
// Nothing here moves fast: a slow frame rate turns a quick shake into a stutter, and that read as a glitch.
const UP = new THREE.Vector3(0, 1, 0), fw = V(), rt = V(), lf = V();
const qp = new THREE.Quaternion(), ql = new THREE.Quaternion(), qw = new THREE.Quaternion(), qI = new THREE.Quaternion(), ax = V();
const tS = V(), tE = V(), tH = V(), tA = V(), tB = V(), tP = V(), tM = V(), v1 = V(), v2 = V(), tg = V(), pole = V(), want = V(), vs = V();
// turn a bone about an axis given in the room's own directions
function turn(bone, axis, angle) {
  if (!bone || !angle) return;
  bone.parent.getWorldQuaternion(qp);
  ax.copy(axis).applyQuaternion(qp.invert()).normalize();
  bone.quaternion.premultiply(ql.setFromAxisAngle(ax, angle));
}
// turn a bone by a rotation given in the room's own directions (w: how much of it)
function turnWorld(bone, q, w = 1) {
  if (w < 1) q = qw.copy(qI).slerp(q, w);
  bone.parent.getWorldQuaternion(qp);
  ql.copy(qp).invert().multiply(q).multiply(qp);
  bone.quaternion.premultiply(ql);
  bone.updateMatrixWorld(true);
}
const qr = new THREE.Quaternion();
// bring a wrist to a point in the room: shoulder and elbow turn, the elbow leans toward `pole`
function reach(upper, fore, hand, target, w, pole) {
  if (!upper || !fore || !hand || w <= 0.002) return;
  upper.getWorldPosition(tS); fore.getWorldPosition(tE); hand.getWorldPosition(tH);
  const a = tS.distanceTo(tE), b = tE.distanceTo(tH);
  const to = tA.copy(target).sub(tS); let d = to.length();
  d = Math.min(Math.max(d, Math.abs(a - b) + 0.02), a + b - 0.005); to.normalize();
  const goal = tB.copy(tS).addScaledVector(to, d);
  tP.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const elbow = tM.copy(tS).addScaledVector(to, a * cosA).addScaledVector(tP, a * sinA);
  turnWorld(upper, qr.setFromUnitVectors(v1.copy(tE).sub(tS).normalize(), v2.copy(elbow).sub(tS).normalize()), w);
  fore.getWorldPosition(tE); hand.getWorldPosition(tH);
  turnWorld(fore, qr.setFromUnitVectors(v1.copy(tH).sub(tE).normalize(), v2.copy(goal).sub(tE).normalize()), w);
}
// point a hand's fingers along a direction in the room
function aim(hand, mid, dir, w) {
  if (!hand || !mid || w <= 0.002) return;
  hand.getWorldPosition(tH); mid.getWorldPosition(tM);
  turnWorld(hand, qr.setFromUnitVectors(v1.copy(tM).sub(tH).normalize(), v2.copy(dir).normalize()), w);
}
// turn a forearm that carries its hand as one piece until the fingers run along `fingers` and the thumb side of the
// hand lies toward `thumb` (both in the room's own directions)
const qf = new THREE.Quaternion(), tC = V(), tD = V(), tX = V(), tF = V();
function setHand(fore, rig, fingers, thumb, w) {
  if (!fore || !rig || w <= 0.002) return;
  fore.getWorldQuaternion(qf);
  tF.copy(fingers).normalize();
  turnWorld(fore, qr.setFromUnitVectors(tC.copy(rig.fingers).applyQuaternion(qf).normalize(), tF), w);
  fore.getWorldQuaternion(qf);
  const axis = tX.copy(rig.fingers).applyQuaternion(qf).normalize();
  tC.copy(rig.across).applyQuaternion(qf); tC.addScaledVector(axis, -tC.dot(axis)).normalize();
  tD.copy(thumb); tD.addScaledVector(axis, -tD.dot(axis)).normalize();
  const angle = Math.atan2(axis.dot(v1.crossVectors(tC, tD)), tC.dot(tD));
  turnWorld(fore, qr.setFromAxisAngle(axis, angle * w));
}
// the same kind of hand, turned only about the line from elbow to fingertips, so the fingertips stay where they were put
function rollHand(fore, hand, rig, thumb, w) {
  if (!fore || !hand || !rig || w <= 0.002) return;
  fore.getWorldPosition(tE); hand.getWorldPosition(tH);
  const axis = tX.copy(tH).sub(tE).normalize();
  fore.getWorldQuaternion(qf);
  tC.copy(rig.across).applyQuaternion(qf); tC.addScaledVector(axis, -tC.dot(axis)).normalize();
  tD.copy(thumb); tD.addScaledVector(axis, -tD.dot(axis)).normalize();
  turnWorld(fore, qr.setFromAxisAngle(axis, Math.atan2(axis.dot(v1.crossVectors(tC, tD)), tC.dot(tD)) * w));
}
// a hand that follows its own bones, turned about the line of its fingers until its thumb side lies toward `thumb`
function rollTo(hand, mid, idx, pinky, thumb, w) {
  if (!hand || !mid || !idx || !pinky || w <= 0.002) return;
  hand.getWorldPosition(tH); mid.getWorldPosition(tM);
  const axis = tX.copy(tM).sub(tH).normalize();
  idx.getWorldPosition(tC); pinky.getWorldPosition(tD); tC.sub(tD); tC.addScaledVector(axis, -tC.dot(axis)).normalize();
  tD.copy(thumb); tD.addScaledVector(axis, -tD.dot(axis)).normalize();
  turnWorld(hand, qr.setFromAxisAngle(axis, Math.atan2(axis.dot(v1.crossVectors(tC, tD)), tC.dot(tD)) * w));
}
// ---- Sam's new hands (newHand): set at the end of the sleeve every frame, after the arm has been posed
const qh = new THREE.Quaternion(), qg = new THREE.Quaternion(), mB = new THREE.Matrix4(), bx = V(), by = V(), bz = V();
const CURL = [0.55, 0.7, 0.45];   // knuckle, middle and last joint of a finger, in radians at a full curl
const joint = (b) => (/\d\d$/.test(b.name) ? (b.name.endsWith('2') ? 2 : 1) : 0);
const tQ = V();
function handQ(h, F, T, out) {
  bx.copy(F).normalize(); const d = T.dot(bx); by.copy(T).addScaledVector(bx, -d).normalize(); bz.crossVectors(bx, by);
  return out.setFromRotationMatrix(mB.makeBasis(bx, by, bz)).multiply(h.local);
}
// a gesture asks for the hand: fingers along F, thumb side toward T, w of the way there, fingers curled by `curl` (0 open, 1 closed)
function askHand(h, F, T, w, curl) { h.F.copy(F); h.T.copy(T); h.w = w; h.curl = curl; }
function placeHands(p) {
  if (!p.graft) return;
  for (const h of [p.graft.r, p.graft.l]) {
    if (!h) continue;
    h.fore.updateWorldMatrix(true, false);
    h.fore.getWorldQuaternion(qf);
    // at rest it lies where his own hand did: fingers down the line of the arm, thumb to the front
    handQ(h, tC.copy(h.rig.fingers).applyQuaternion(qf), tD.copy(h.rig.across).applyQuaternion(qf), qh);
    if (h.w > 0.002) qh.slerp(handQ(h, h.F, h.T, qg), h.w);
    h.holder.position.copy(h.anchor).applyMatrix4(h.fore.matrixWorld);
    h.holder.quaternion.copy(qh);
    for (const b of h.fingers) b.quaternion.copy(b.userData.rest);
    h.holder.updateMatrixWorld(true);
    // the fingers: a little curled at rest, opened to wave, closed round the other hand to shake
    const c = (0.4 + (h.curl - 0.4) * h.w) * (h.S === 'R' ? 1 : -1);
    tX.copy(h.al).applyQuaternion(qh).normalize();   // the line across the palm, in the room
    for (const b of h.fingers) turn(b, tX, c * CURL[joint(b)]);
    h.holder.updateMatrixWorld(true);
    h.w = 0;
  }
}
// hands held together low in front, the way someone stands to bow
function clasp(p, w) {
  if (w <= 0.002 || !p.b.s1) return; dirs(p);
  p.b.s1.getWorldPosition(tg).addScaledVector(fw, 0.2).addScaledVector(UP, -0.12).addScaledVector(rt, 0.02);
  reach(p.b.uar, p.b.far, p.b.har, tg, w, pole.set(0, -0.3, 0).addScaledVector(rt, 1).addScaledVector(fw, -0.5));
  p.b.s1.getWorldPosition(tg).addScaledVector(fw, 0.22).addScaledVector(UP, -0.13).addScaledVector(lf, 0.02);
  reach(p.b.ual, p.b.fal, p.b.hal, tg, w, pole.set(0, -0.3, 0).addScaledVector(lf, 1).addScaledVector(fw, -0.5));
}
// the person's own directions, from the way the body faces
function dirs(p) { const f = p.a.facing; fw.set(Math.sin(f), 0, Math.cos(f)); rt.set(-Math.cos(f), 0, Math.sin(f)); lf.copy(rt).negate(); }
// a face bone moved from where it rests, by an offset in the room's own directions (metres)
function nudge(p, k, x, y, z) {
  const bone = p.b[k]; if (!bone) return;
  bone.parent.getWorldQuaternion(qp); bone.parent.getWorldScale(vs);
  v1.set(x, y, z).applyQuaternion(qp.invert()).divide(vs);
  bone.position.copy(p.rest[k]).add(v1);
}
// a smile: the corners of the mouth go up and out, the cheeks lift, the lower lids rise a little. `open` parts the lips to speak.
function face(p, smile, open, dt) {
  dirs(p);
  const s = smile * 2.4, u = 0.0048 * s, o = 0.0042 * s;
  nudge(p, 'mcl', lf.x * o - fw.x * 0.001 * s, u, lf.z * o - fw.z * 0.001 * s);
  nudge(p, 'mcr', rt.x * o - fw.x * 0.001 * s, u, rt.z * o - fw.z * 0.001 * s);
  nudge(p, 'ckl', 0, 0.003 * s, 0); nudge(p, 'ckr', 0, 0.003 * s, 0);
  nudge(p, 'lul', 0, 0.001 * s, 0); nudge(p, 'lur', 0, 0.001 * s, 0);
  // a blink now and then
  p.blink -= dt; if (p.blink < -0.13) p.blink = 2.4 + Math.random() * 3.6;
  const lid = p.blink < 0 ? 1 : 0;
  nudge(p, 'ebl', 0, 0.0012 * s + 0.002 * lid, 0); nudge(p, 'ebr', 0, 0.0012 * s + 0.002 * lid, 0);
  nudge(p, 'etl', 0, -0.0075 * lid, 0); nudge(p, 'etr', 0, -0.0075 * lid, 0);
  if (p.b.jaw && open) turn(p.b.jaw, lf, JAW * open);
}
// the head (and a little of the neck) turns to look at a point in the room; the eyes lead, the body stays
function lookTo(p, x, y, z, dt, rate = 3) {
  const a = p.a, hy = (p.a.height || 1.75) * 0.93;
  const wantYaw = THREE.MathUtils.clamp(wrap(Math.atan2(x - a.pos.x, z - a.pos.z) - a.facing), -1.0, 1.0);
  const dist = Math.hypot(x - a.pos.x, z - a.pos.z) || 1;
  const wantPitch = THREE.MathUtils.clamp(Math.atan2(hy - y, dist), -0.35, 0.35);
  const k = Math.min(1, dt * rate);
  p.yaw += (wantYaw - p.yaw) * k; p.pitch += (wantPitch - p.pitch) * k;
}
function applyLook(p, nod = 0) {
  dirs(p);
  turn(p.b.neck, UP, p.yaw * 0.35); turn(p.b.head, UP, p.yaw * 0.65);
  turn(p.b.head, lf, p.pitch * 0.7 + nod);
}

// ---- gestures (w: 0 none, 1 fully there)
// a hand over the heart
function heart(p, w) {
  if (w <= 0.002 || !p.b.s2) return; dirs(p);
  p.b.s2.getWorldPosition(tg).addScaledVector(fw, 0.17).addScaledVector(UP, 0.05).addScaledVector(lf, 0.045);
  reach(p.b.uar, p.b.far, p.b.har, tg, w, pole.set(0, -1, 0).addScaledVector(rt, 0.7));
  aim(p.b.har, p.b.mr, want.copy(lf).addScaledVector(UP, 0.55), w * 0.9);
}
// two fingers to the peak of a cap
function cap2(p, w) {
  if (w <= 0.002 || !p.b.head) return; dirs(p);
  p.b.head.getWorldPosition(tg).addScaledVector(UP, 0.13).addScaledVector(fw, 0.11).addScaledVector(rt, 0.13);
  reach(p.b.uar, p.b.far, p.b.har, tg, w, pole.copy(rt).addScaledVector(UP, -0.25));
  aim(p.b.har, p.b.mr, want.copy(lf).addScaledVector(UP, 0.35), w * 0.9);
}
// a wave: the hand up beside the head, swaying slowly (the left hand for someone whose right is full)
function wave(p, w, t) {
  const left = p.hands === 'waveL', up = left ? p.b.ual : p.b.uar;
  if (w <= 0.002 || !up) return; dirs(p);
  const out = left ? lf : rt, s = Math.sin(t * 6.2832 * 1.15 + p.ph);
  const fore = left ? p.b.fal : p.b.far, hand = left ? p.b.hal : p.b.har, rig = left ? p.rigid.l : p.rigid.r;
  const gh = p.graft && (left ? p.graft.l : p.graft.r);
  if (rig && fore && hand && !gh) {
    // a hand that is one piece with its forearm: the elbow is lifted out to the side, the forearm stands up from it
    // and sways from the elbow, and it is turned until the fingers point up and the open palm faces the way the body does
    up.getWorldPosition(tS); fore.getWorldPosition(tE); hand.getWorldPosition(tH);
    const a = tS.distanceTo(tE), b = tE.distanceTo(tH);
    pole.copy(out).multiplyScalar(0.75).addScaledVector(fw, 0.3).addScaledVector(UP, 0.45).normalize();
    want.copy(UP).addScaledVector(out, 0.26 * s).addScaledVector(fw, 0.1).normalize();
    tg.copy(tS).addScaledVector(pole, a).addScaledVector(want, b);
    reach(up, fore, hand, tg, w, pole);
    setHand(fore, rig, want, left ? rt : lf, w);
    return;
  }
  up.getWorldPosition(tg).addScaledVector(out, 0.2 + 0.07 * s).addScaledVector(UP, 0.3).addScaledVector(fw, 0.2);
  reach(up, fore, hand, tg, w, pole.set(0, -1, 0).addScaledVector(out, 0.6));
  if (gh) askHand(gh, want.copy(UP).addScaledVector(out, 0.35 * s), left ? rt : lf, w, 0.1);   // open palm to the front
  else aim(hand, left ? p.b.ml : p.b.mr, want.copy(UP).addScaledVector(out, 0.35 * s), w * 0.9);
}
// two people shake right hands at a point between them
const grip = V();
function shake(pa, pb, w, t) {
  if (w <= 0.002 || !pa.b.uar || !pb.b.uar) return;
  pa.b.uar.getWorldPosition(v1); pb.b.uar.getWorldPosition(v2);
  grip.copy(v1).add(v2).multiplyScalar(0.5); grip.y = Math.min(v1.y, v2.y) - 0.3 + 0.022 * w * Math.sin(t * 6.2832 * 1.3);
  for (const p of [pa, pb]) {
    dirs(p);
    // a hand that is one piece with its forearm has its "wrist" bone at the fingertips: those go past the meeting
    // point into the other palm, and the forearm is rolled thumb up
    const gh = p.graft && p.graft.r;
    if (gh || !p.rigid.r) {
      // palm against palm, thumbs up, fingers closed round the other hand: each palm a finger's width to its owner's
      // right of the meeting point
      want.copy(fw).addScaledVector(UP, -0.08).normalize();
      tg.copy(grip).addScaledVector(rt, 0.014);
      pole.set(0, -1, 0).addScaledVector(rt, 0.45);
      if (gh) {
        // the arm brings the old fingertip bone there first; then the little that is left, so the new palm is on the spot
        reach(p.b.uar, p.b.far, p.b.har, tg, w, pole);
        p.b.far.updateWorldMatrix(true, false); p.b.har.getWorldPosition(tQ);
        tC.copy(gh.anchor).applyMatrix4(p.b.far.matrixWorld).addScaledVector(want, gh.palm);
        tQ.addScaledVector(tD.copy(tg).sub(tC), w);
        reach(p.b.uar, p.b.far, p.b.har, tQ, 1, pole);
        askHand(gh, want, UP, w, 1);
      } else {
        reach(p.b.uar, p.b.far, p.b.har, tQ.copy(tg).addScaledVector(want, -0.065), w, pole);
        aim(p.b.har, p.b.mr, want, w * 0.9); rollTo(p.b.har, p.b.mr, p.b.ir, p.b.pr, UP, w * 0.9);
        if (p.b.ir && p.b.pr) {
          p.b.ir.getWorldPosition(tC); p.b.pr.getWorldPosition(tD); tX.copy(tC).sub(tD).normalize();
          for (const b of p.fingers) turn(b, tX, 0.75 * w * CURL[joint(b)]);
        }
      }
      continue;
    }
    tg.copy(grip).addScaledVector(fw, 0.06);
    reach(p.b.uar, p.b.far, p.b.har, tg, w, pole.set(0, -1, 0).addScaledVector(rt, 0.45));
    rollHand(p.b.far, p.b.har, p.rigid.r, UP, w);
  }
}

// ------------------------------------------------------------ the story, by the clock
// where someone is on the way to their place: a pure function of the story clock, so a slow frame never loses a step
function prof(u, r) { u = Math.min(1, Math.max(0, u)); if (u < r) return (u * u) / (2 * r * (1 - r)); if (u > 1 - r) return 1 - ((1 - u) * (1 - u)) / (2 * r * (1 - r)); return (u - r / 2) / (1 - r); }
function along(path, s, out) {
  let rest = s;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (rest <= d || i === path.length - 2) { const k = Math.min(1, rest / d); out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; return out; }
    rest -= d;
  }
  return out;
}
const at = [0, 0], camAt = V();
const lineAt = (t) => LINES.find((l) => t >= l.at && t < l.at + l.dur) || null;
const said = (id, t) => { const l = LINES.find((x) => x.who === id); return l ? { on: t >= l.at && t < l.at + l.dur, k: hold(t, l.at - 0.3, l.at + l.dur + 0.5, 0.7), l } : { on: false, k: 0, l: null }; };
// how far the lips part while a line is said: slow, uneven syllables, never a flutter
const lips = (t, l) => (0.35 + 0.65 * Math.abs(Math.sin((t - l.at) * 7.4) * Math.sin((t - l.at) * 2.9 + 0.6))) * hold(t, l.at, l.at + l.dur, 0.18);

const dbg = (window.__endingDebug ||= {});
function live(p, dt, t) {
  const a = p.a, now = lineAt(t), mine = said(p.id, t), end = t >= END_AT;
  let nod = 0, bow = 0, smile = 0.25, open = 0;
  if (!p.lead) {
    // where they are: waiting, walking over, saying thank you, walking round, or in their place
    const u1 = (t - p.in.at) / p.in.dur, u2 = (t - p.out.at) / p.out.dur;
    const leg = u2 > 0 ? p.out : p.in, u = u2 > 0 ? u2 : u1;
    const walking = u > 0 && u < 1, home = u2 >= 1, there = u1 >= 1 && u2 <= 0;
    if (walking) { along(leg.path, leg.len * prof(u, 0.5 / leg.dur), at); a.glide(at[0], at[1], Math.max(dt, 1e-3)); }
    else {
      const stand = home ? p.spot : there ? p.thanks : p.in.path[0];
      a.glide(stand[0], stand[1], Math.max(dt, 1e-3)); a.moving = 0;
      // turned to the two of them (Joel to Sam, whose hand he takes); once in their place, to us
      const to = home ? camAt : (p.id === 'joel' && there ? sam.a.pos : M);
      a.face(to.x, to.z, dt * 0.9);
    }
    a.update(dt);
    // eyes: the two of them while walking over and while thanking them; whoever is speaking; at the end, us
    if (end) lookTo(p, camAt.x, camAt.y, camAt.z, dt);
    else if (walking && leg === p.out) lookTo(p, a.pos.x + Math.sin(a.facing) * 3, 1.5, a.pos.z + Math.cos(a.facing) * 3, dt, 2);
    else if (now && now.who !== p.id && (home || !there)) { const o = cast[now.who].a; lookTo(p, o.pos.x, 1.55, o.pos.z, dt, 2.2); }
    else { const o = (Math.floor(t / 2.7 + people.indexOf(p)) % 2 ? sam : tanu).a; lookTo(p, o.pos.x, 1.6, o.pos.z, dt, 2); }
    const l = p.line || mira.line, k = hold(t, l.at - 0.3, l.at + l.dur + 0.5, 0.7);
    smile = there ? 0.75 + 0.25 * k : home ? 0.7 : (u1 > 0 ? 0.5 : 0.35);
    if (end) smile = 1;
    if (mine.on) open = lips(t, mine.l);
    // a bow of the head as the thanks are said (Claire bows from the waist)
    nod = 0.15 * hold(t, l.at + l.dur - 1.3, l.at + l.dur + 0.5, 0.5);
    if (p.hands === 'bow') bow = 0.2 * hold(t, l.at + l.dur - 1.6, l.at + l.dur + 0.4, 0.6);
    if (bow) { dirs(p); turn(p.b.s1, lf, bow); turn(p.b.s2, lf, bow * 0.6); }
    applyLook(p, nod);
    // what the hands do while the thanks are said, and the wave at the very end
    const g = hold(t, l.at - 0.2 + (p.line ? 0 : 0.5), l.at + l.dur + 0.3, 0.7);
    const n = people.indexOf(p), bye = ramp(t, END_AT + 0.7 + (n % 4) * 0.25, END_AT + 1.6 + (n % 4) * 0.25);
    if (p.hands === 'heart') heart(p, g);
    else if (p.hands === 'cap') cap2(p, g);
    else if (p.hands === 'wave' || p.hands === 'waveL') wave(p, g, t);
    else if (p.hands === 'bow') clasp(p, g);
    // Mira stands right behind Sam: a raised hand of hers showed above his head like a hand of his own
    if (bye > 0) { if (p.hands === 'bow' || p.id === 'stranger_cleaner' || p.id === 'stranger_office') heart(p, bye); else wave(p, bye, t); }
  } else {
    // the two leads: they wait, turn to the people coming, answer, and at the end look at us
    const other = p === sam ? tanu : sam;
    const to = t < TURN_AT ? Math.atan2(other.a.pos.x - a.pos.x, other.a.pos.z - a.pos.z) * 0.6 + EAST * 0.4 : EAST + (p === sam ? -0.1 : 0.1);
    a.facing += wrap(to - a.facing) * Math.min(1, dt * 1.6);
    a.moving = 0; a.update(dt);
    // eyes: each other first, then whoever is walking up or speaking, each other again as they answer, then us
    const walker = people.find((o) => !o.lead && t > o.in.at + 0.6 && t < o.in.at + o.in.dur + 0.2);
    if (end) lookTo(p, camAt.x, camAt.y, camAt.z, dt);
    else if (now && now.who === other.id) lookTo(p, other.a.pos.x, 1.6, other.a.pos.z, dt, 2.4);
    else if (now && now.who === p.id) lookTo(p, t - now.at < now.dur * 0.55 ? -1.2 : other.a.pos.x, 1.6, t - now.at < now.dur * 0.55 ? 2.05 : other.a.pos.z, dt, 2.4);
    else if (now) { const o = cast[now.who].a; lookTo(p, o.pos.x, 1.6, o.pos.z, dt, 2.4); }
    else if (t > LEADS_AT - 0.4) lookTo(p, other.a.pos.x, 1.6, other.a.pos.z, dt, 2.4);
    else if (walker) lookTo(p, walker.a.pos.x, 1.6, walker.a.pos.z, dt, 2);
    else if (t < TURN_AT) lookTo(p, other.a.pos.x, 1.6, other.a.pos.z, dt, 2);
    else lookTo(p, 1.5, 1.5, 2.8, dt, 1.5);
    smile = 0.35 + 0.45 * ramp(t, CAST_AT, CAST_AT + 6) + 0.2 * ramp(t, LEADS_AT, LEADS_AT + 1);
    if (mine.on) open = lips(t, mine.l);
    // a nod back to each one who thanks them
    for (const l of LINES) if (!cast[l.who].lead) nod += 0.12 * hold(t, l.at + l.dur - 0.5, l.at + l.dur + 0.9, 0.45);
    applyLook(p, nod);
    if (p === sam) { const j = cast.joel.line; shake(sam, cast.joel, hold(t, j.at - 0.1, j.at + j.dur + 0.15, 0.6), t); }
    const bye = ramp(t, END_AT + 1.7, END_AT + 2.6);
    if (bye > 0) wave(p, bye, t);
  }
  p.smile += (smile - p.smile) * Math.min(1, dt * 2.5);
  face(p, dbg.smile ?? p.smile, dbg.open ?? open, dt);
  placeHands(p);
}

// ------------------------------------------------------------ the camera: a few held shots, cut on each new speaker
const eye = V(), aimAt = V(), headAt = V(), tmp = V();
let cut = null, cutT = 0;
function headOf(p, out) { if (p.b.head) p.b.head.getWorldPosition(out); else out.set(p.a.pos.x, 1.55, p.a.pos.z); return out; }
// a close shot of someone, from where Sam and Tanu stand
function close(p, t, dist, fov, sideways) {
  headOf(p, tmp); tmp.y += 0.07;
  if (cutT === 0) headAt.copy(tmp); else headAt.lerp(tmp, 0.18);
  const dx = M.x - headAt.x, dz = M.z - headAt.z, d = Math.hypot(dx, dz) || 1;
  const push = Math.min(1, cutT / 5) * 0.1;
  eye.set(headAt.x + (dx / d) * (dist - push) - (dz / d) * sideways, headAt.y + 0.02, headAt.z + (dz / d) * (dist - push) + (dx / d) * sideways);
  aimAt.copy(headAt); aimAt.y -= 0.035;
  camera.fov = fov;
}
function shot(t, dt = 0) {
  const name = dbg.shot || (SHOTS.filter(([s]) => t >= s).pop() || SHOTS[0])[1];
  if (name !== cut) { cut = name; cutT = 0; } else cutT += dt;
  const k = cutT;
  if (name === 'wide') { eye.set(-4.95 + 0.05 * k, 1.75, 3.55 - 0.02 * k); aimAt.set(-0.3, 1.2, 2.5); camera.fov = 50; }
  else if (name === 'four') { eye.set(-2.92 + 0.012 * k, 1.6, 2.07); aimAt.set(-1.2, 1.43, 2.07); camera.fov = 46; }
  else if (name === 'shake') { eye.set(-2.55 + 0.015 * k, 1.38, 3.95); aimAt.set(-2.55, 1.17, 2.4); camera.fov = 50; }
  else if (name === 'leads') { eye.set(-1.85 - 0.015 * k, 1.5, 2.05); aimAt.set(M.x, 1.47, M.z); camera.fov = 44; }
  else if (name === 'all') { const e = ease(k / 4.5); eye.set(-1.85 + 1.0 * e, 1.5 + 0.38 * e, 2.05); aimAt.set(-3.3, 1.4 - 0.08 * e, 2.05); camera.fov = 44 + 8 * e; }
  else close(cast[name], t, 1.15, 40, name === 'frank' ? -0.12 : 0.12);
  camera.position.copy(eye); camera.position.y += 0.006 * Math.sin(t * 0.9);
  camera.lookAt(aimAt); camera.updateProjectionMatrix();
  fill.position.copy(camera.position); fill.position.y += 0.25;
  // Grace is fair and all in white: her close shot takes less light, or she burns out
  const soft = name === 'grace' ? 0.4 : 1;
  keyW.intensity = 24 * soft; fill.intensity = 1.5 * soft;
}
camAt.set(-0.85, 1.85, 2.05);   // where we stand at the end: everyone looks here

// ------------------------------------------------------------ what is heard: each line in its speaker's own voice, and laughter at the end
let level = 0.58;
try {
  const v = { master: 80, effects: 80, ...(window.__settings || JSON.parse(localStorage.getItem('bat.settings') || 'null') || {}) };
  level = (v.master / 100) * (v.effects / 100) * 0.9;
} catch { /* the default level stands */ }
let voice = null, saidUpTo = -1;
function speak(l) {
  if (FAST) return;
  if (voice) { try { voice.pause(); } catch { /* already over */ } }
  voice = new Audio(`/outro/voices/${l.who}/${voiceKey(l.text)}.mp3`);
  voice.volume = Math.min(1, level * 1.5);
  voice.play().catch(() => { /* no sound allowed yet: the words are still on screen */ });
}
// A real recording of a room full of people laughing (public/sfx/group_laugh1.ogg and group_laugh2.ogg, by tim.kahn on
// Freesound, CC BY 4.0, credited in CREDITS.md), played softly once everyone has turned to us: a warm room, not a joke.
// It is played from this page so the shared sound list stays as it is, and it goes down with the picture.
const laughter = (() => {
  let ctx = null, out = null, next = 0;
  const takes = [], playing = new Set();
  // each cue: seconds into the story, which take, how loud, how fast, and where in the take it starts
  const CUES = [[END_AT + 1.0, 1, 0.34, 0.97, 0], [END_AT + 3.3, 0, 0.4, 1.0, 0], [END_AT + 6.4, 1, 0.34, 1.0, 0.25]];
  function start([, i, lv, rate, from]) {
    const buf = takes[i];
    if (!buf) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate;
    const n = ctx.currentTime, len = (buf.duration - from) / rate;
    g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(lv, n + 0.5);
    g.gain.setValueAtTime(lv, n + Math.max(0.55, len - 0.9)); g.gain.linearRampToValueAtTime(0, n + len);
    src.connect(g).connect(out); src.start(n, from);
    playing.add(src); src.onended = () => playing.delete(src);
  }
  return {
    get state() { return { ctx: ctx ? ctx.state : 'none', takes: takes.filter(Boolean).length, next, playing: playing.size, gain: out ? out.gain.value : 0 }; },
    unlock() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) {
        ctx = new AC(); out = ctx.createGain(); out.gain.value = level; out.connect(ctx.destination);
        ['group_laugh1', 'group_laugh2'].forEach((name, i) => fetch(`/outro/sfx/${name}.ogg`).then((r) => r.arrayBuffer())
          .then((b) => ctx.decodeAudioData(b)).then((buf) => { takes[i] = buf; }).catch(() => {}));
      }
      if (ctx.state === 'suspended') ctx.resume();
    },
    // called every frame with the story clock: starts each cue when its moment comes (a cue missed by more than a
    // second, because sound was not allowed yet, is dropped: half a laugh would sound cut)
    tick(t) {
      const on = ctx && ctx.state === 'running' && !FAST;
      while (next < CUES.length && t >= CUES[next][0]) { const c = CUES[next++]; if (on && t - c[0] < 1) start(c); }
    },
    level(k) { if (out) out.gain.setTargetAtTime(level * Math.max(0, Math.min(1, k)), ctx.currentTime, 0.08); },
    stop() {
      if (!ctx) return;
      next = CUES.length; out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => { for (const s of [...playing]) { try { s.stop(); } catch { /* already over */ } } }, 600);
    },
  };
})();

// ------------------------------------------------------------ the beats
function toScene() {
  state.phase = 'scene'; state.t = 0;
  card.style.opacity = '0'; black.style.transition = 'opacity 2.6s ease'; black.style.opacity = '0';
  setTimeout(() => { card.hidden = true; }, 1500);
  sound.play('saved', 0.7); sound.bed('hum', true);
  // the score under the thank-yous: one warm piece (src/engine/music.js; the player's music volume and switch apply)
  if (!FAST) music.play('ending');
}
function toFade() {
  state.phase = 'fade'; state.fadeT = 0; cap.style.opacity = '0';
  if (!FAST) music.duck(0.5, FADE);   // it stays, quietly, under "Fin"
  black.style.transition = `opacity ${FADE}s linear`; black.style.opacity = '1';
}
function toFin() {
  if (state.phase === 'fin') return;
  state.phase = 'fin';
  try { sessionStorage.removeItem('bat.endAgain'); } catch { /* no storage: nothing to clear */ }
  black.style.transition = 'none'; black.style.opacity = '1'; card.hidden = true; cap.style.opacity = '0'; skipHint.hidden = true;
  renderer.setAnimationLoop(null); sound.quiet(); laughter.stop();
  if (!FAST) music.duck(0.5, 1);
  if (voice) { try { voice.pause(); } catch { /* already over */ } }
  if (document.pointerLockElement) document.exitPointerLock();
  fin.hidden = false; void fin.offsetWidth; fin.style.opacity = '1';
  document.getElementById('again').focus({ preventScroll: true });
}
addEventListener('keydown', (e) => {
  sound.unlock(); laughter.unlock();
  if (state.phase === 'fin') { if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') location.assign(LOBBY); return; }
  if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); toFin(); }
});
addEventListener('pointerdown', () => { sound.unlock(); laughter.unlock(); });

// the words under the picture: who is speaking (in red) and what they say, or a line of the story
let capOn = null, low = false;
const SAID_BY = Math.max(...LINES.map((l) => l.at + l.dur));   // the last word of the last line
function words(t) {
  const l = lineAt(t), c = l ? null : CAPTIONS.find(([a, b]) => t >= a && t < b);
  const key = l ? l.text : c ? c[2] : '';
  if (key === capOn) return;
  capOn = key;
  if (!key) { cap.style.opacity = '0'; return; }
  cap.replaceChildren();
  if (l) { const b = document.createElement('b'); b.textContent = cast[l.who].name; cap.append(b); }
  cap.append(document.createTextNode(key)); cap.style.opacity = '1';
}
// A full graphics card can drop this page's picture. Then the story waits (no voices over a blank screen): the card
// usually hands the picture back within a moment; if it does not, the page loads itself again, once.
let lost = false, lostT = 0;
canvas.addEventListener('webglcontextlost', () => { lost = true; lostT = 0; if (voice) { try { voice.pause(); } catch { /* already over */ } } });
canvas.addEventListener('webglcontextrestored', () => { lost = false; if (voice && state.phase === 'scene') voice.play().catch(() => {}); });
function frame(dtReal) {
  if (state.phase === 'fin') return;
  if (lost) {
    lostT += dtReal;
    if (lostT > 5 && !sessionStorage.getItem('bat.endAgain')) { sessionStorage.setItem('bat.endAgain', '1'); location.reload(); }
    else if (lostT > 12) toFin();   // the picture is not coming back: the last words and the buttons are plain text
    return;
  }
  if (state.phase === 'card') {
    state.cardT += dtReal;
    if (state.ready && state.cardT >= CARD) toScene();
    return;
  }
  const dt = Math.min(dtReal, 0.12) * RATE;   // a slow frame still moves everyone the whole way: the story keeps the clock
  state.t += dt;
  const t = state.t;
  fx.tick(t, camera);
  for (const p of people) live(p, dt, t);
  shade.update();
  shot(t, dt);
  // each line is said once, as the clock reaches it
  for (let i = saidUpTo + 1; i < LINES.length && t >= LINES[i].at; i++) { saidUpTo = i; if (t - LINES[i].at < 1) speak(LINES[i]); }
  laughter.tick(t);
  if (state.phase === 'scene') {
    // the music sits down under the voices and comes back up for the wave
    const under = !FAST && t >= LINES[0].at - 0.3 && t < SAID_BY;
    if (under !== low) { low = under; if (low) music.duck(0.45, 0.6); else music.duck(1, 1.5); }
    words(t);
    if (t >= SCENE) toFade();
  } else if (state.phase === 'fade') {
    state.fadeT += dtReal;
    laughter.level(1 - state.fadeT / FADE);
    if (state.fadeT >= FADE + 0.7) { toFin(); return; }
  }
  post.render(t);
}
const clock = new THREE.Clock();
sound.unlock(); laughter.unlock();
state.ready = true; wait.textContent = '';
// one frame behind the black with nothing left out for being off screen, so every shader is built and every picture
// is on the graphics card before the story opens (the first look at a new corner of the room must not make it wait)
const unseen = [];
scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; unseen.push(o); } });
for (const p of people) p.a.update(0.016); shot(0); post.render(0);
for (const o of unseen) o.frustumCulled = true;
renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 1)));
window.__ending = { state, people, cast, frame, toScene, toFade, toFin, camera, renderer, scene, post, play, shot, laughter, LINES, SHOTS, dbg };
