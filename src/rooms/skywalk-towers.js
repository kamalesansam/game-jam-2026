import * as THREE from 'three';

// The two towers the skywalk joins, as seen from outside the tube.
//
// Inside the tube the city, towers included, is one picture rendered from mid span (sky.jpg). It is right only near
// that point. Once the camera leaves the tube the picture's towers slide against the live landing blocks, so the
// towers are rebuilt here as live geometry and drawn only while the camera is outside.
//
// The layout follows tools/blender/skywalk_ends.py, the script that built the towers in the picture: a podium whose
// curtain wall faces the canyon at x = 7.25, a shaft set back to x = 19.25 rising 27 floors, concrete piers and flanks
// at the north corners. The glass is a few big quads with one shader that draws the frame, the reflections and the
// rooms behind each pane (interior mapping), so the whole curtain wall is one draw call and the concrete another.

const MOD = 1.375;          // curtain wall module (m)
const FTF = 3.9;            // floor to floor (m)
const STREET = -34;         // the street, 34 m below the deck (tools/blender/skywalk_world.py)
const SHAFT_BASE = 3.888;   // the shaft's first floor sits on its plinth
const SHAFT_TOP = 109.2;    // 27 floors above the podium roof
const CROWN = 110.4;        // parapet round the shaft's roof
const OUT = 0.05;           // the glass quads sit on the face of the main mullions, 5 cm proud of the glass

// ---------------------------------------------------------------- shared GLSL
const COMMON = /* glsl */`
  precision highp float;
  precision highp int;
  precision highp sampler2D;
  uniform vec3 cameraPosition;
  uniform sampler2D uSky;
  uniform float uTurn;

  uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
  float rnd(int a, int b, int c){ return float(pcg(uint(a) ^ pcg(uint(b) ^ pcg(uint(c) + 1013904223u)))) * (1.0 / 4294967296.0); }

  // the sky picture's direction convention, the same one the background and the rain use
  vec2 equirect(vec3 d){
    float c = cos(uTurn), s = sin(uTurn);
    d = vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
    return vec2(atan(d.z, d.x) * 0.1591549 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.3183099 + 0.5);
  }
  vec3 sky(vec3 d, float lod){ return textureLod(uSky, equirect(normalize(d)), max(lod, 0.0)).rgb; }

  // how much of a pixel of width w centred on x lies inside [a, b]: a box filter, so thin lines fade instead of crawling
  float cover(float x, float a, float b, float w){
    w = max(w, 1e-4);
    return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0);
  }
  // the same for a pattern repeating every p, on over [a, b] inside each period; far away it settles to its average
  float pcover(float x, float p, float a, float b, float w){
    float c = 0.5 * (a + b);
    float xx = x - c; xx -= p * floor(xx / p + 0.5);
    return mix(cover(xx, a - c, b - c, w), (b - a) / p, smoothstep(0.35 * p, p, w));
  }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    ivec2 k = ivec2(i) + 4096;
    float a = rnd(k.x, k.y, 7), b = rnd(k.x + 1, k.y, 7), c = rnd(k.x, k.y + 1, 7), d = rnd(k.x + 1, k.y + 1, 7);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  // haze: the Blender city keeps half its contrast at 300 m; the veil takes the colour of the blurred city behind
  vec3 haze(vec3 col, vec3 v, float dist){
    float k = 1.0 - exp(-dist * 0.0016);
    return mix(col, sky(v, 8.0) * 0.8, k);
  }
  // Where to read a reflection from the picture. A ray that would meet a canyon wall of either tower is aimed at that
  // wall and the wall is looked up from where the picture was taken, so the other tower, or the shaft above a roof,
  // sits where it should in the glass. Anything else is far enough off to read by direction alone.
  const vec3 C_SKY = vec3(0.0, 1.55, 0.0);
  vec3 mirrorDir(vec3 p, vec3 R){
    float best = 1e9; vec3 q = vec3(0.0);
    for (int i = 0; i < 4; i++){
      float c = i == 0 ? -19.25 : i == 1 ? -7.25 : i == 2 ? 7.25 : 19.25;
      if (R.x * c <= 0.0) continue;            // only walls seen from the canyon side
      float t = (c - p.x) / R.x;
      if (t < 0.3 || t > best) continue;
      vec3 h = p + R * t;
      bool ok = h.z > -5.0 && h.z < 80.0 && (abs(c) < 10.0 ? (h.y < 3.95 && h.y > -34.0) : (h.y > 3.9 && h.y < 109.2));
      if (ok){ best = t; q = h; }
    }
    return best < 1e8 ? q - C_SKY : R;
  }
`;

const VERT = /* glsl */`
  precision highp float;
  uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix;
  in vec3 position; in vec3 aO; in vec4 aE; in vec3 aInfo; in vec2 aQuiet;
  out vec3 vWorld; flat out vec3 vO; flat out vec4 vE; flat out vec3 vInfo; flat out vec2 vQuiet;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vO = aO; vE = aE; vInfo = aInfo; vQuiet = aQuiet;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

// ---------------------------------------------------------------- the curtain wall
const GLASS_FRAG = /* glsl */`
  ${COMMON}
  in vec3 vWorld; flat in vec3 vO; flat in vec4 vE; flat in vec3 vInfo; flat in vec2 vQuiet;
  out vec4 outColor;

  const float MOD = ${MOD.toFixed(3)};
  const float FTF = ${FTF.toFixed(3)};
  const float OUT = ${OUT.toFixed(3)};
  const float CEIL = 2.94;          // ceiling height inside, from each floor
  // room widths in modules, ten modules at a time; one bit per room start (bit 10 is the block's end)
  const int PAT[8] = int[8](1061, 1097, 1105, 1057, 1093, 1193, 1173, 1169);
  const float SHARE[5] = float[5](0.06, 0.15, 0.30, 0.45, 0.62);

  bool edgeAt(int mask, int k, bool mir){ int kk = mir ? 10 - k : k; return k <= 0 || k >= 10 || ((mask >> kk) & 1) != 0; }

  // one office: where it runs along the facade, how deep and how bright, its colour, what is in it, and whether
  // anyone left the lights on
  struct Room { float h0; float w; float d; float bv; vec3 tint; float wl; float wh; int kind; int lamps; bool lit; bool away;
                bool blinds; bool glow; int id; };

  Room roomAt(int seed, int f, int bay, int nb, float quietLo, float quietHi, bool quietFloor){
    Room r;
    int fk = f + 4000;
    int off = int(rnd(seed, fk, 11) * 10.0);
    int j = bay + off, B = j / 10, jj = j - B * 10;
    int mask = PAT[int(rnd(seed, fk, 100 + B) * 8.0)];
    bool mir = rnd(seed, fk, 200 + B) < 0.5;
    int s = jj; for (int q = 0; q < 10; q++){ if (edgeAt(mask, s, mir)) break; s--; }
    int e = jj + 1; for (int q = 0; q < 10; q++){ if (edgeAt(mask, e, mir)) break; e++; }
    int i0 = max(B * 10 - off + s, 0), i1 = min(B * 10 - off + e, nb);
    r.h0 = float(i0) * MOD; r.w = float(i1 - i0) * MOD;
    int id = fk * 1024 + i0; r.id = id;
    float share = SHARE[int(rnd(seed, fk, 7) * 5.0)];
    r.lit = rnd(seed, id, 1) < share;
    float hc = r.h0 + 0.5 * r.w;
    if (quietFloor && f == 0 && hc > quietLo && hc < quietHi) r.lit = false;   // the offices beside the landing are shut
    r.d = 6.3 - 1.4 * rnd(seed, id, 2);
    r.bv = 0.55 + 0.7 * rnd(seed, id, 3);
    float ti = rnd(seed, id, 4) * 13.0;
    // the picture was rendered with a 5000 K white balance, so its warm rooms read cream, not orange
    r.tint = ti < 5.0 ? vec3(1.0, 0.74, 0.54) : ti < 9.0 ? vec3(1.0, 0.82, 0.66) : ti < 12.0 ? vec3(1.0, 0.9, 0.8) : vec3(0.44, 0.69, 1.0);
    r.wl = 0.16 + 0.1 * rnd(seed, id, 5); r.wh = 0.5 + 0.25 * rnd(seed, id, 6);
    float k = rnd(seed, id, 8);
    r.kind = k < 0.6 ? 0 : k < 0.8 ? 1 : 2;           // desks, meeting, lounge
    float l = rnd(seed, id, 9);
    r.lamps = l < 0.5 ? 0 : l < 0.75 ? 1 : 2;           // rows along the glass, lines running back, square panels
    r.away = rnd(seed, id, 10) < 0.5;
    r.blinds = rnd(seed, id, 12) < 0.3;
    r.glow = !r.lit && rnd(seed, id, 13) < 0.14;          // someone left a screen on
    return r;
  }

  // front-to-back compositing of the room's contents
  void layer(inout vec3 acc, inout float tr, float a, vec3 c){ acc += tr * a * c; tr *= 1.0 - a; }

  vec3 lampsOn(Room R, float uc, float dc, float fu, float fd){
    if (R.lamps == 0){
      float row = 0.0;
      for (int i = 0; i < 3; i++){ float dr = 1.25 + 1.75 * float(i); if (dr < R.d - 0.4) row += cover(dc, dr - 0.055, dr + 0.055, fd); }
      float along = pcover(uc - 0.35, 1.5, 0.0, 1.2, fu) * cover(uc, 0.25, R.w - 0.25, fu);
      return vec3(row * along * 2.9);
    }
    if (R.lamps == 1){
      float line = pcover(uc - 0.5 * MOD + 0.035, MOD, 0.0, 0.07, fu) * cover(dc, 0.7, R.d - 0.5, fd);
      return vec3(line * 2.4);
    }
    float sq = pcover(uc - 0.6, 1.8, 0.0, 0.6, fu) * pcover(dc - 1.0, 1.8, 0.0, 0.6, fd)
             * cover(uc, 0.3, R.w - 0.3, fu) * cover(dc, 0.9, R.d - 0.3, fd);
    return vec3(sq * 1.7);
  }

  // the lamps' light where it lands: brighter under each row or line, fading between them
  float pool(Room R, float u, float d){
    if (R.lamps == 0) return 0.72 + 0.28 * cos(6.2831853 * (d - 1.25) / 1.75);
    if (R.lamps == 1) return 0.78 + 0.22 * cos(6.2831853 * (u - 0.5 * MOD) / MOD);
    return 0.74 + 0.26 * cos(6.2831853 * (u - 0.9) / 1.8) * cos(6.2831853 * (d - 1.3) / 1.8);
  }

  // what comes back out through one pane: the room's walls, ceiling and lamps, its furniture, its blinds
  vec3 interior(Room R, int seed, float u, float yl, float sx, float sy, float fh, float fy, float fsx, float fsy){
    vec3 E = R.lit ? 0.45 * R.bv * R.tint : vec3(0.0);
    vec3 amb = vec3(0.0006, 0.0008, 0.0012);       // the city's glow on a dark room's walls
    // where the ray leaves the room box
    float dEx = R.d; int face = 0;
    if (sy > 1e-4){ float dc = max((CEIL - yl) / sy, 0.0); if (dc < dEx){ dEx = dc; face = 1; } }
    else if (sy < -1e-4){ float df = max((0.012 - yl) / sy, 0.0); if (df < dEx){ dEx = df; face = 2; } }
    if (sx > 1e-4){ float ds = max((R.w - 0.06 - u) / sx, 0.16); if (ds < dEx){ dEx = ds; face = 3; } }
    else if (sx < -1e-4){ float ds = max((0.06 - u) / sx, 0.16); if (ds < dEx){ dEx = ds; face = 3; } }
    float ue = u + sx * dEx, ye = yl + sy * dEx;
    float fu = fh + dEx * fsx, fyy = fy + dEx * fsy;
    vec3 back;
    if (face == 0){
      float g = pow(clamp(ye / CEIL, 0.0, 1.0), 1.4);
      // wall panels a module wide, each a little off the next, and a dark skirting
      float panel = 0.93 + 0.14 * rnd(seed, R.id, 40 + int(floor((R.h0 + ue) / MOD)));
      // the lamps nearest the wall throw bright scallops down it from the ceiling
      float per = R.lamps == 0 ? 1.5 : R.lamps == 1 ? MOD : 1.8;
      float x = ue - (R.lamps == 0 ? 0.95 : R.lamps == 1 ? 0.5 * MOD : 0.9);
      x -= per * floor(x / per + 0.5);
      float scallop = exp(-x * x / (0.04 + 0.22 * max(CEIL - ye, 0.0))) * smoothstep(0.6, 2.9, ye);
      scallop *= 1.0 - smoothstep(0.15, 0.5, fu);
      back = E * mix(R.wl, R.wh, g) * panel * (0.85 + 0.6 * scallop) * (1.0 - 0.5 * cover(ye, 0.0, 0.1, fyy)) + amb;
      // a door to the corridor in most rooms, a green exit sign over it, and a screen on the wall of a meeting room
      float du = 0.7 + (R.w - 1.6) * rnd(seed, R.id, 20);
      bool hasDoor = rnd(seed, R.id, 21) > 0.35;
      float door = hasDoor ? cover(ue, du, du + 0.92, fu) * cover(ye, 0.0, 2.1, fyy) : 0.0;
      // in a dark room the door is sometimes open onto a corridor that is still lit
      vec3 doorC = R.lit ? E * 0.12 + amb : rnd(seed, R.id, 24) < 0.14 ? vec3(0.05, 0.042, 0.03) : amb;
      back = mix(back, doorC, door);
      if (hasDoor && rnd(seed, R.id, 25) < 0.4)
        back += vec3(0.04, 0.5, 0.14) * 0.5 * cover(ue, du + 0.26, du + 0.66, fu) * cover(ye, 2.2, 2.36, fyy);
      if (R.kind == 1){
        float tv = cover(ue, 0.5 * R.w - 0.8, 0.5 * R.w + 0.8, fu) * cover(ye, 1.0, 1.9, fyy) * step(0.4, rnd(seed, R.id, 22));
        vec3 tvc = rnd(seed, R.id, 23) < 0.4 && R.lit ? vec3(0.22, 0.32, 0.45) : vec3(0.004);
        back = mix(back, tvc, tv);
      }
    } else if (face == 1){
      float fd = fyy / max(sy, 0.03);
      float grid = max(pcover(R.h0 + ue, 0.6, -0.008, 0.008, fu), pcover(dEx, 0.6, -0.008, 0.008, fd));
      float tile = 0.95 + 0.1 * rnd(int(floor((R.h0 + ue) / 0.6)) + 9000, int(floor(dEx / 0.6)) + 9000, R.id);
      back = E * mix(0.3, 0.42, dEx / R.d) * tile * (1.0 - 0.25 * grid) + amb;
      if (R.lit) back += lampsOn(R, ue, dEx, fu + abs(sx) * fd * 0.5, fd) * R.bv * mix(R.tint, vec3(1.0), 0.45);
    } else if (face == 2){
      back = E * vec3(0.5, 0.58, 0.75) * mix(0.09, 0.17, clamp(dEx / R.d, 0.0, 1.0)) * pool(R, ue, dEx) + amb * 0.6;
    } else {
      float a = clamp(dEx / R.d, 0.0, 1.0), b = clamp(ye / CEIL, 0.0, 1.0);
      back = E * mix(mix(R.wl * 0.8, R.wl, a), mix(R.wh * 0.7, R.wh * 0.85, a), b) + amb * 0.8;
    }

    vec3 acc = vec3(0.0); float tr = 1.0;

    // blinds, each pane pulled to its own height, hanging just inside the glass
    if (R.blinds){
      float db = 0.12;
      float ub = u + sx * db, yb = yl + sy * db;
      int pane = int(floor((R.h0 + ub) / MOD));
      float p = rnd(seed, R.id, 300 + pane);
      float bottom = p < 0.25 ? 3.2 : p < 0.45 ? 0.12 : mix(0.7, 2.7, rnd(seed, R.id, 400 + pane));
      float fb = fy + db * fsy;
      float a = cover(yb, bottom, 3.0, fb);
      float bar = cover(yb, bottom - 0.035, bottom + 0.005, fb) * step(bottom, 2.99);
      vec3 cloth = R.lit ? E * 0.62 * (0.92 + 0.08 * sin(yb * 90.0)) : amb * 1.5;
      layer(acc, tr, a, cloth);
      layer(acc, tr, bar, R.lit ? E * 0.08 : amb * 0.5);
    }

    // a structural column every fourth module
    {
      int i0 = int(floor(R.h0 / MOD + 0.5));
      int k = i0 + ((4 - (i0 & 3)) & 3);
      for (int q = 0; q < 2; q++){
        float hc = float(k) * MOD - R.h0;
        if (hc + 0.7 < R.w && R.d > 1.5){
          float a = hc + 0.2, b = hc + 0.7;
          float lo = a - max(sx * 0.9, sx * 1.4), hi = b - min(sx * 0.9, sx * 1.4);
          float c = cover(u, lo, hi, fh + 1.15 * fsx) * step(0.9, dEx);
          bool front = (u + sx * 0.9) > a && (u + sx * 0.9) < b;
          layer(acc, tr, c, (front ? E * 0.36 : E * 0.22) + amb);
        }
        k += 4;
      }
    }

    // a person or two, standing about
    if (R.lit && rnd(seed, R.id, 30) < 0.16){
      for (int q = 0; q < 2; q++){
        if (q == 1 && rnd(seed, R.id, 31) < 0.5) break;
        float dp = 1.1 + (R.d - 2.2) * rnd(seed, R.id, 32 + q);
        if (dp > dEx) continue;
        float up = 0.5 + (R.w - 1.0) * rnd(seed, R.id, 34 + q);
        float pu = u + sx * dp - up, py = yl + sy * dp;
        float w = fh + dp * fsx, wy = fy + dp * fsy;
        float body = cover(pu, -0.19, 0.19, w) * cover(py, 0.92, 1.46, wy);
        float legs = (cover(pu, -0.17, -0.03, w) + cover(pu, 0.03, 0.17, w)) * cover(py, 0.0, 0.94, wy);
        float arms = (cover(pu, -0.27, -0.18, w) + cover(pu, 0.18, 0.27, w)) * cover(py, 0.82, 1.42, wy);
        float hr = length(vec2(pu, (py - 1.62) * 0.85));
        float head = clamp((0.105 - hr) / max(w, 1e-3) + 0.5, 0.0, 1.0);
        float a = clamp(body + legs + arms + head, 0.0, 1.0);
        vec3 cloth = E * (0.03 + 0.08 * rnd(seed, R.id, 36 + q));
        layer(acc, tr, a, mix(cloth, E * 0.22 * vec3(1.0, 0.8, 0.7), head));
      }
    }

    if (R.kind == 0){
      // rows of desks with screens and chairs; a person facing away from the glass has their screen facing it
      for (int row = 0; row < 2; row++){
        float d0 = row == 0 ? (R.away ? 1.3 : 0.75) : 3.3;
        if (row == 1 && d0 + 1.3 > R.d) break;
        float cd = R.away ? d0 - 0.62 : d0 + 0.86;
        float md = d0 + (R.away ? 0.52 : 0.16);
        // things in depth order: chair in front (if away), desk edge, desk top, screen, chair behind
        for (int part = 0; part < 5; part++){
          float dk = part == 0 ? cd - 0.2 : part == 1 ? d0 - 0.375 : part == 2 ? d0 : part == 3 ? md : cd + 0.43;
          if (part == 0 && !R.away) continue;
          if (part == 4 && R.away) continue;
          float hit;
          float uk, yk, w, wy;
          if (part == 2){
            // the desk top, seen from above or below
            if (abs(sy) < 0.02) continue;
            float dt = (0.735 - yl) / sy;
            if (dt < 0.0 || dt > dEx) continue;
            uk = u + sx * dt; w = fh + dt * fsx;
            float fdt = (fy + dt * fsy) / abs(sy);
            float k = floor((uk - 0.85) / 1.45 + 0.5), uc = 0.85 + 1.45 * k;
            if (k < 0.0 || uc + 0.6 > R.w - 0.15 || rnd(seed, R.id, 500 + row * 40 + int(k)) > 0.85) continue;
            hit = cover(uk - uc, -0.6, 0.6, w) * cover(dt, d0 - 0.375, d0 + 0.375, fdt);
            layer(acc, tr, hit, E * 0.15 + amb);
            continue;
          }
          if (dk > dEx || dk < 0.13) continue;
          uk = u + sx * dk; yk = yl + sy * dk; w = fh + dk * fsx; wy = fy + dk * fsy;
          float k = floor((uk - 0.85) / 1.45 + 0.5), uc = 0.85 + 1.45 * k;
          if (k < 0.0 || uc + 0.6 > R.w - 0.15 || rnd(seed, R.id, 500 + row * 40 + int(k)) > 0.85) continue;
          float x = uk - uc;
          if (part == 1){
            hit = cover(x, -0.6, 0.6, w) * cover(yk, 0.70, 0.745, wy);
            hit = max(hit, (cover(x, -0.6, -0.56, w) + cover(x, 0.56, 0.6, w)) * cover(yk, 0.0, 0.71, wy));
            layer(acc, tr, hit, E * 0.08 + amb);
          } else if (part == 3){
            float scr = cover(x, -0.27, 0.27, w) * cover(yk, 0.86, 1.2, wy);
            float stand = cover(x, -0.04, 0.04, w) * cover(yk, 0.735, 0.88, wy);
            bool on = R.away && rnd(seed, R.id, 600 + row * 40 + int(k)) < 0.7;
            float kk = 0.5 + 0.7 * rnd(seed, R.id, 700 + row * 40 + int(k));
            bool glowing = R.glow && row == 0 && int(k) == int(rnd(seed, R.id, 14) * 3.0);
            vec3 sc = (R.lit && on) || (glowing && R.away) ? vec3(0.55, 0.75, 1.0) * 0.62 * kk : E * 0.025 + amb * 0.5;
            layer(acc, tr, max(scr, stand), sc);
          } else {
            // chair back
            float a = cover(x, -0.23, 0.23, w) * cover(yk, 0.47, 0.98, wy);
            a = max(a, cover(x, -0.03, 0.03, w) * cover(yk, 0.05, 0.47, wy));
            layer(acc, tr, a, E * 0.035 + amb * 0.5);
          }
        }
      }
    } else if (R.kind == 1){
      // a meeting table with chairs down both sides
      float L = min(3.4, R.w - 1.6), c0 = 0.5 * R.w;
      if (L > 0.8){
        for (int part = 0; part < 4; part++){
          float dk = part == 0 ? 1.68 : part == 1 ? 2.1 : part == 2 ? 2.7 : 3.75;
          if (part == 2){
            if (abs(sy) < 0.02) continue;
            float dt = (0.74 - yl) / sy;
            if (dt < 0.0 || dt > dEx) continue;
            float uk = u + sx * dt;
            float fdt = (fy + dt * fsy) / abs(sy);
            layer(acc, tr, cover(uk, c0 - 0.5 * L, c0 + 0.5 * L, fh + dt * fsx) * cover(dt, 2.1, 3.3, fdt), E * 0.15 + amb);
            continue;
          }
          if (dk > dEx) continue;
          float uk = u + sx * dk, yk = yl + sy * dk, w = fh + dk * fsx, wy = fy + dk * fsy;
          if (part == 1){
            layer(acc, tr, cover(uk, c0 - 0.5 * L, c0 + 0.5 * L, w) * cover(yk, 0.70, 0.745, wy), E * 0.08 + amb);
          } else {
            float n = floor(L / 0.8);
            float x = uk - (c0 - 0.5 * L + 0.4);
            float on = pcover(x, 0.8, -0.24, 0.24, w) * cover(x, -0.3, n * 0.8 - 0.5, w);
            layer(acc, tr, on * cover(yk, 0.45, 1.02, wy), E * 0.04 + amb * 0.5);
          }
        }
      }
    } else {
      // a sofa against the back and a low table
      float c0 = 0.5 * R.w;
      for (int part = 0; part < 3; part++){
        float dk = part == 0 ? 2.2 : part == 1 ? R.d - 0.95 : R.d - 0.35;
        if (dk > dEx) continue;
        float uk = u + sx * dk, yk = yl + sy * dk, w = fh + dk * fsx, wy = fy + dk * fsy;
        if (part == 0) layer(acc, tr, cover(uk, c0 - 0.5, c0 + 0.5, w) * cover(yk, 0.36, 0.42, wy), E * 0.12 + amb);
        else if (part == 1) layer(acc, tr, cover(uk, c0 - 1.1, c0 + 1.1, w) * cover(yk, 0.0, 0.45, wy), E * 0.09 * R.tint + amb);
        else layer(acc, tr, cover(uk, c0 - 1.1, c0 + 1.1, w) * cover(yk, 0.45, 0.85, wy), E * 0.12 * R.tint + amb);
      }
    }

    // a screen left on in a dark room throws a little blue light round it
    if (R.glow){
      vec3 at = vec3(ue - (0.85 + 1.45 * floor(rnd(seed, R.id, 14) * 3.0)), ye - 1.0, dEx - 1.82);
      back += vec3(0.30, 0.42, 0.62) * 0.05 * exp(-dot(at, at) * 0.6);
    }
    return acc + tr * back;
  }

  void main(){
    vec3 V = vWorld - cameraPosition;
    float dist = length(V);
    vec3 v = V / dist;
    vec3 eh = vec3(vE.x, 0.0, vE.y), en = vec3(vE.z, 0.0, vE.w);
    float h = dot(vWorld - vO, eh);
    float y = vWorld.y;
    // the view ray in the facade's frame: along it, up, and into the building
    vec3 r = vec3(dot(v, eh), v.y, -dot(v, en));
    float rz = max(r.z, 0.02);
    float sx = r.x / rz, sy = r.y / rz;
    // every derivative is taken here, before any branch
    float fh = fwidth(h), fy = fwidth(y);
    float fsx = fwidth(sx), fsy = fwidth(sy);
    float pix = length(fwidth(v));
    float lod0 = log2(max(pix, 1e-6) * 4096.0 / 6.2831853);

    int nb = int(vInfo.x + 0.5);
    int seed = int(vInfo.y + 0.5);
    float cosT = clamp(r.z, 0.0, 1.0);
    float fres = pow(1.0 - cosT, 5.0);

    // ---- the frame: a mullion at every module, every second one a deeper main post; transoms at sill and head
    float hm = h + sx * OUT * 0.5;
    float kf = floor(hm / MOD + 0.5);
    float c = kf * MOD;
    bool mainPost = mod(kf, 2.0) < 0.5;
    float mw = mainPost ? 0.085 : 0.055;
    float dF = mainPost ? 0.0 : 0.018;
    float mlo = c - 0.5 * mw - max(sx * dF, sx * OUT), mhi = c + 0.5 * mw - min(sx * dF, sx * OUT);
    float mCov = cover(h, mlo, mhi, fh);
    float mFront = cover(h + sx * dF, c - 0.5 * mw, c + 0.5 * mw, fh);

    float ym = y + sy * OUT * 0.5;
    float fm = floor(ym / FTF), ylm = ym - fm * FTF;
    float tc = fm * FTF + (ylm < 1.5 ? 0.02 : ylm < 3.45 ? 3.0 : FTF + 0.02);
    float tlo = tc - 0.03 - max(sy * 0.016, sy * OUT), thi = tc + 0.03 - min(sy * 0.016, sy * OUT);
    float tCov = cover(y, tlo, thi, fy);
    float tFront = cover(y + sy * 0.016, tc - 0.03, tc + 0.03, fy);
    float frame = 1.0 - (1.0 - mCov) * (1.0 - tCov);

    // ---- where the ray meets the glass
    float hg = h + sx * OUT, yg = y + sy * OUT;
    int f = int(floor(yg / FTF));
    float yl = yg - float(f) * FTF;
    int bay = clamp(int(floor(hg / MOD)), 0, nb - 1);
    float fyg = fy + OUT * fsy;
    float spand = pcover(yg - 3.03, FTF, 0.0, FTF - 3.03 - 0.01, fyg);

    // every pane sits a hair off true, each its own way, so the city breaks up from pane to pane
    float ax = (rnd(seed, bay, f + 9000) - 0.5) * 0.0044, ay = (rnd(seed, bay, f + 19000) - 0.5) * 0.0032;
    vec3 nrm = normalize(en + eh * ax + vec3(0.0, ay, 0.0));
    vec3 R = reflect(v, nrm);
    vec3 dirS = mirrorDir(vWorld, R);
    vec3 refl = sky(dirS, lod0 + 0.4);

    vec3 col = vec3(0.0);
    float glassW = (1.0 - frame) * (1.0 - spand);
    float roomLit = 0.0;
    if (glassW > 0.002){
      Room Rm = roomAt(seed, f, bay, nb, vQuiet.x, vQuiet.y, vInfo.z > 0.5);
      roomLit = Rm.lit ? Rm.bv : 0.0;
      vec3 inside = interior(Rm, seed, hg - Rm.h0, yl, sx, sy, fh, fy, fsx, fsy);
      float F = 0.06 + 0.94 * fres;
      vec3 glass = refl * F + inside * (1.0 - F) * vec3(0.80, 0.86, 0.86);
      col += glassW * glass;
    }
    if (spand > 0.002){
      // the spandrel: dark enamelled glass over the slab edge, a softer mirror
      vec3 s = vec3(0.0011, 0.0012, 0.0014) + sky(dirS, lod0 + 2.2) * (0.045 + 0.9 * fres) * 0.7;
      col += (1.0 - frame) * spand * s;
    }
    if (frame > 0.002){
      // graphite aluminium, wet: a blurred mirror on the faces, and the room's light caught on the reveals
      vec3 fr = sky(reflect(v, en), lod0 + 4.5) * (0.035 + 0.35 * fres) + vec3(0.0014, 0.0015, 0.0017);
      vec3 sideN = mCov > tCov ? (sx > 0.0 ? -eh : eh) : vec3(0.0, sy > 0.0 ? -1.0 : 1.0, 0.0);
      vec3 sd = sky(reflect(v, sideN), lod0 + 4.0) * 0.12 + vec3(0.0012, 0.0013, 0.0015);
      if (roomLit > 0.0) sd += vec3(0.05, 0.04, 0.03) * roomLit;
      float front = mCov > tCov ? mFront / max(mCov, 1e-3) : tFront / max(tCov, 1e-3);
      col += frame * mix(sd, fr, clamp(front, 0.0, 1.0));
    }
    col = haze(col, v, dist);
    outColor = vec4(col, 1.0);
  }`;

// ---------------------------------------------------------------- concrete
const CONC_VERT = /* glsl */`
  precision highp float;
  uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix;
  in vec3 position; in vec3 normal; in vec3 aPanel; in vec3 aStart;
  out vec3 vWorld; flat out vec3 vN; flat out vec3 vPanel; flat out vec3 vStart;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz; vN = normal; vPanel = aPanel; vStart = aStart;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const CONC_FRAG = /* glsl */`
  ${COMMON}
  in vec3 vWorld; flat in vec3 vN; flat in vec3 vPanel; flat in vec3 vStart;
  out vec4 outColor;
  const float STREET = ${STREET.toFixed(1)};

  void main(){
    vec3 V = vWorld - cameraPosition;
    float dist = length(V);
    vec3 v = V / dist;
    vec3 n = vN;
    bool flat_ = abs(n.y) > 0.5;
    vec3 t = flat_ ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), n));
    // face coordinates counted from where this face's panels start, so the joints land on its edges
    vec3 q = vWorld - vStart;
    float s = dot(q, t);
    float yy = flat_ ? q.z : q.y;
    float fs = fwidth(s), fyy = fwidth(yy);
    float pix = length(fwidth(v));
    float lod0 = log2(max(pix, 1e-6) * 4096.0 / 6.2831853);

    float pw = vPanel.x, ph = vPanel.y;
    float cosT = clamp(-dot(v, n), 0.0, 1.0);
    float fr5 = pow(1.0 - cosT, 5.0);
    // the city's light on the face: the blurred picture round its normal, half its colour taken out by the grey
    // concrete, and the warm wash of the street lamps low down
    vec3 sk = sky(n, 9.0);
    vec3 E = mix(vec3(dot(sk, vec3(0.3, 0.55, 0.15))), sk, 0.35) * 3.4
           + vec3(1.0, 0.66, 0.32) * 0.03 * exp(-(vWorld.y - STREET) / 7.0);
    vec3 col;
    if (vPanel.z > 1.5){
      // a roof: 600 mm pavers on pedestals, open joints, and standing water where the slabs have settled
      float joint = max(pcover(s, 0.6, -0.004, 0.004, fs), pcover(yy, 0.6, -0.004, 0.004, fyy));
      float tone = rnd(int(floor(s / 0.6)) + 5000, int(floor(yy / 0.6)) + 5000, 9);
      float water = smoothstep(0.5, 0.62, vnoise(vec2(s, yy) * 0.28) * 0.75 + vnoise(vec2(s, yy) * 1.9) * 0.25);
      vec3 alb = vec3(0.30, 0.30, 0.31) * (0.8 + 0.35 * tone) * (1.0 - 0.6 * joint) * (1.0 - 0.55 * water);
      col = alb * E;
      vec3 R = reflect(v, n);
      float F = mix((0.03 + 0.5 * fr5) * (1.0 - joint), 0.02 + 0.98 * fr5, water);
      col += F * sky(mirrorDir(vWorld, R), lod0 + mix(5.5, 0.6, water));
    } else {
      bool board = vPanel.z > 0.5;
      // cast panels with 20 mm joints, storey by storey
      float joint = max(pcover(s, pw, -0.01, 0.01, fs), pcover(yy, ph, -0.01, 0.01, fyy));
      // board marks on the cast-in-place blocks: 15 cm boards, each a little off the next in tone
      float boardTone = 1.0;
      if (board){
        float bi = floor(yy / 0.15);
        boardTone = 0.86 + 0.28 * rnd(int(bi) + 5000, int(floor(s / 2.4)) + 5000, 3);
        joint = max(joint * 0.6, pcover(yy, 0.15, -0.003, 0.003, fyy) * 0.5);
      }
      // tie holes in a grid on every panel
      vec2 th = vec2(s - pw * floor(s / pw), yy - ph * floor(yy / ph));
      vec2 tg = vec2(mod(th.x - 0.3, 0.6) - 0.3, mod(th.y - 0.32, 0.65) - 0.325);
      float tie = clamp((0.016 - length(tg)) / max(max(fs, fyy), 1e-4) + 0.5, 0.0, 1.0) * (flat_ ? 0.0 : 1.0);
      // mottling, and rain streaks running down from each panel's top edge
      // detail finer than a pixel is faded to its average, so far faces do not sparkle
      float fp = max(fs, fyy);
      float mot = vnoise(vec2(s, yy) * 1.7) * 0.6 + mix(vnoise(vec2(s, yy) * 6.1), 0.5, smoothstep(0.05, 0.2, fp * 6.1)) * 0.4;
      float below = yy - ph * floor(yy / ph);
      float streak = mix(vnoise(vec2(s * 7.0, yy * 0.3)), 0.5, smoothstep(0.05, 0.2, fs * 7.0)) * smoothstep(0.0, 0.7, (ph - below) / ph + 0.2);
      float wet = clamp(0.35 + 0.75 * streak - 0.3 * mot, 0.0, 1.0);
      if (flat_) wet = 0.8;
      vec3 tint = vec3(0.47, 0.47, 0.475);
      // each cast panel came from its own pour, a little lighter or darker than the next
      float pour = 0.88 + 0.24 * rnd(int(floor(s / pw)) + 7000, int(floor(yy / ph)) + 7000, 5);
      vec3 alb = tint * pour * (0.62 + 0.55 * mot) * boardTone * (1.0 - 0.4 * wet) * (1.0 - 0.6 * joint) * (1.0 - 0.6 * tie);
      // a block sits in the corner of the tower's face: less of the city reaches it close in
      float ao = board ? mix(0.45, 1.0, smoothstep(0.0, 2.6, 7.25 - abs(vWorld.x))) : 1.0;
      col = alb * E * ao;
      // wet sheen: a soft, broken mirror of the city, a little sharper where water runs
      vec3 nn = normalize(n + t * (mot - 0.5) * 0.08);
      vec3 R = reflect(v, nn);
      float F = (0.02 + 0.6 * fr5) * wet * (1.0 - joint);
      col += F * sky(mirrorDir(vWorld, R), lod0 + mix(8.0, 5.0, wet));
    }
    col = haze(col, v, dist);
    outColor = vec4(col, 1.0);
  }`;

// ---------------------------------------------------------------- geometry
// One curtain wall face: origin of its first module at floor 0 on the glass plane, the way the modules run, the way
// it faces, how many modules, and the heights it spans.
function wallQuads(faces) {
  const pos = [], aO = [], aE = [], aInfo = [], aQuiet = [], index = [];
  for (const w of faces) {
    for (const [ya, yb, ha, hb] of w.parts) {
      const base = pos.length / 3;
      for (const [hh, yy] of [[ha, ya], [hb, ya], [hb, yb], [ha, yb]]) {
        pos.push(w.o[0] + w.h[0] * hh + w.n[0] * OUT, yy, w.o[2] + w.h[2] * hh + w.n[2] * OUT);
        aO.push(...w.o);
        aE.push(w.h[0], w.h[2], w.n[0], w.n[2]);
        aInfo.push(w.bays, w.seed, w.quiet ? 1 : 0);
        aQuiet.push(...(w.quietSpan || [0, 0]));
      }
      // wind each quad so its front faces out of the building: the corners run along h, then up, so the
      // front face points along h x up = (-h.z, 0, h.x)
      const out = -w.h[2] * w.n[0] + w.h[0] * w.n[2] > 0;
      if (out) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aO', new THREE.Float32BufferAttribute(aO, 3));
  g.setAttribute('aE', new THREE.Float32BufferAttribute(aE, 4));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(aInfo, 3));
  g.setAttribute('aQuiet', new THREE.Float32BufferAttribute(aQuiet, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

function towerWalls(sx, seed0) {
  // sx is +1 for the east tower and -1 for the west: the west is the east seen in a mirror
  const X = (x) => sx * x;
  const nPod = 61, nPodN = 24, nShaftN = 15;
  const canyonH = [0, 0, 1], canyonN = [-sx, 0, 0];
  const northH = [sx, 0, 0], northN = [0, 0, -1];
  return [
    { // the podium's canyon wall; floor 0 stops either side of the landing block
      o: [X(7.25), 0, -4.125], h: canyonH, n: canyonN, bays: nPod, seed: seed0 + 1,
      quiet: true, quietSpan: [-11 + 4.125, 11 + 4.125],
      parts: [[STREET, 0, 0, nPod * MOD], [0, 3.03, 0, MOD], [0, 3.03, 5 * MOD, nPod * MOD]],
    },
    { // the podium's north wall, past its concrete flank
      o: [X(15.5), 0, -5], h: northH, n: northN, bays: nPodN, seed: seed0 + 2,
      parts: [[STREET, 3.03, 0, nPodN * MOD]],
    },
    { // the shaft, set back twelve metres
      o: [X(19.25), 0, -4.125], h: canyonH, n: canyonN, bays: nPod, seed: seed0 + 3,
      parts: [[SHAFT_BASE, SHAFT_TOP, 0, nPod * MOD]],
    },
    {
      o: [X(27.5), 0, -5], h: northH, n: northN, bays: nShaftN, seed: seed0 + 4,
      parts: [[SHAFT_BASE, SHAFT_TOP, 0, nShaftN * MOD]],
    },
  ];
}

// Concrete: boxes given as [x0, x1, y0, y1, z0, z1] for the east tower, with the panel size their joints follow.
function concreteParts() {
  const P = (b, pw, ph, board = 0, skip = '') => ({ b, pw, ph, board, skip });
  return [
    // podium: canyon parapet either side of the landing, corner pier, north flank, north parapet, far corner
    P([7.18, 7.55, 3.03, 3.95, -4.125, -2.76], 2.75, FTF, 0, 'x+'),
    P([7.18, 7.55, 3.03, 3.95, 2.75, 80], 2.75, FTF, 0, 'x+'),
    P([7.18, 8.10, STREET, 3.95, -5.07, -4.125], 0.92, FTF, 0, 'x+z+'),
    P([8.10, 15.5, STREET, 3.95, -5.07, -4.70], 2.4667, FTF, 0, 'z+'),
    P([15.5, 49.25, 3.03, 3.95, -5.07, -4.70], 2.75, FTF, 0, 'z+'),
    P([48.5, 49.25, STREET, 3.03, -5.07, -4.70], 0.75, FTF, 0, 'z+'),
    // shaft: plinth on the podium roof, corner pier, north flank, crown, far corner
    P([19.18, 19.55, 3.6, SHAFT_BASE, -4.125, 80], 2.75, FTF, 0, 'x+'),
    P([19.18, 20.10, 3.6, CROWN, -5.07, -4.125], 0.92, FTF, 0, 'x+z+'),
    P([20.10, 27.5, 3.6, CROWN, -5.07, -4.70], 2.4667, FTF, 0, 'z+'),
    P([19.18, 19.55, SHAFT_TOP, CROWN, -4.125, 80], 2.75, FTF, 0, 'x+'),
    P([27.5, 49.25, SHAFT_TOP, CROWN, -5.07, -4.70], 2.75, FTF, 0, 'z+'),
    P([48.125, 49.25, 3.6, SHAFT_TOP, -5.07, -4.70], 1.125, FTF, 0, 'z+'),
  ];
}

// The landing blocks were cast in place: their outer faces get board-marked concrete, laid a centimetre proud of the
// baked walls so they cover them only when the towers are shown. The podium roofs get wet paving the same way, the
// block's roof and the terrace on one grid of slabs (o, the grid's corner in x and z).
function skins() {
  const e = 0.01, r = 3.6 + 0.015;
  const board = [2.65, 5.1, 1], paving = [0.6, 0.6, 2];
  return [
    { p: [[4.6, -1.5 - e, -2.75 - e], [7.18, -1.5 - e, -2.75 - e], [7.18, 3.6, -2.75 - e], [4.6, 3.6, -2.75 - e]], n: [0, 0, -1], k: board },
    { p: [[7.18, -1.5 - e, 2.75 + e], [4.6, -1.5 - e, 2.75 + e], [4.6, 3.6, 2.75 + e], [7.18, 3.6, 2.75 + e]], n: [0, 0, 1], k: board },
    { p: [[4.6, -1.5 - e, 2.75 + e], [7.18, -1.5 - e, 2.75 + e], [7.18, -1.5 - e, -2.75 - e], [4.6, -1.5 - e, -2.75 - e]], n: [0, -1, 0], k: board },
    // the block's roof runs on into the podium's roof terrace
    { p: [[4.6, r, -2.75 - e], [7.55, r, -2.75 - e], [7.55, r, 2.75 + e], [4.6, r, 2.75 + e]], n: [0, 1, 0], k: paving, o: [7.55, -4.70] },
    { p: [[7.55, r, -4.70], [19.18, r, -4.70], [19.18, r, 80], [7.55, r, 80]], n: [0, 1, 0], k: paving, o: [7.55, -4.70] },
  ];
}

function concreteGeometry() {
  const pos = [], nor = [], pan = [], org = [], index = [];
  const quad = (pts, n, panel, start) => {
    const base = pos.length / 3;
    for (const p of pts) { pos.push(...p); nor.push(...n); pan.push(...panel); org.push(...start); }
    // wind by the normal so the face is front facing from outside
    const a = new THREE.Vector3(...pts[0]), b = new THREE.Vector3(...pts[1]), c = new THREE.Vector3(...pts[2]);
    const fn = b.clone().sub(a).cross(c.clone().sub(a));
    if (fn.dot(new THREE.Vector3(...n)) >= 0) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  for (const sx of [1, -1]) {
    const flip = (s) => (sx > 0 ? s : s.replace('x+', 'X').replace('x-', 'x+').replace('X', 'x-'));
    for (const { b, pw, ph, board, skip } of concreteParts()) {
      let [x0, x1, y0, y1, z0, z1] = b;
      if (sx < 0) [x0, x1] = [-x1, -x0];
      const sk = flip(skip);
      const panel = [pw, ph, board];
      // the panels start at the box's corner nearest the canyon and the north end, and at floor level
      const start = [sx * b[0], 0, b[4]];
      if (!sk.includes('x-')) quad([[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [-1, 0, 0], panel, start);
      if (!sk.includes('x+')) quad([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], panel, start);
      if (!sk.includes('z-')) quad([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], panel, start);
      if (!sk.includes('z+')) quad([[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], [0, 0, 1], panel, start);
      if (!sk.includes('y-')) quad([[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], [0, -1, 0], panel, start);
      if (!sk.includes('y+')) quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], panel, start);
    }
    for (const s of skins()) {
      const [ox, oz] = s.o || [s.p[0][0], s.p[0][2]];
      quad(s.p.map(([x, y, z]) => [sx * x, y, z]), [sx * s.n[0], s.n[1], s.n[2]], s.k, [sx * ox, -1.5, oz]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPanel', new THREE.Float32BufferAttribute(pan, 3));
  g.setAttribute('aStart', new THREE.Float32BufferAttribute(org, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- the group
// sky: the city picture; turn: the shared { value } that turns it about y; renderer: to compile the shaders at load,
// so the first frame outside the tube does not stall.
export function makeTowers(renderer, sky, turn) {
  const group = new THREE.Group();
  group.name = 'towers';
  group.visible = false;

  const uniforms = { uSky: { value: sky }, uTurn: turn };
  const glassMat = new THREE.RawShaderMaterial({
    name: 'towers_glass', glslVersion: THREE.GLSL3, uniforms, vertexShader: VERT, fragmentShader: GLASS_FRAG,
  });
  const concMat = new THREE.RawShaderMaterial({
    name: 'towers_concrete', glslVersion: THREE.GLSL3, uniforms, vertexShader: CONC_VERT, fragmentShader: CONC_FRAG,
  });

  const walls = wallQuads([...towerWalls(1, 100), ...towerWalls(-1, 200)]);
  const glass = new THREE.Mesh(walls, glassMat);
  glass.name = 'towers_glass';
  const concrete = new THREE.Mesh(concreteGeometry(), concMat);
  concrete.name = 'towers_concrete';
  group.add(glass, concrete);

  // compile now, while the level loads, not on the first frame the camera steps outside. The driver finishes the
  // work in the background; not waiting for it here keeps the load's order of events as it was.
  const scene = new THREE.Scene();
  scene.add(group);
  renderer.compile(scene, new THREE.PerspectiveCamera(50, 1, 0.1, 400));
  scene.remove(group);

  // drawn only while the camera is outside the tube and its landings; inside, the picture's towers are exact
  const at = new THREE.Vector3();
  group.userData.show = (camera) => {
    if (!camera) { group.visible = false; return; }
    camera.getWorldPosition(at);
    const inside = Math.abs(at.x) < 7.3 && Math.abs(at.z) <= 1.9 && at.y >= -0.6 && at.y <= 3.7;
    group.visible = !inside;
  };
  return group;
}
