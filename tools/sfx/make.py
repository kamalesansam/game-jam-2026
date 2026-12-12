"""Builds the destruction sounds in public/sfx: glass cracking, a bolt shearing, steel coming down, a rail tearing,
the span going, sparks, a tray, a steam pipe. Made from physics, not samples: each hit rings the modes of the thing
that was hit (a steel beam, a glass pane, a thin tray), friction is a stick-slip pulse train, and every sound is
placed in its space with a convolution reverb (an open-air span 24 floors up, a tiled kitchen).

  python3 -I tools/sfx/make.py        (numpy, scipy, ffmpeg)
"""
import os, subprocess
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'sfx')
TMP = '/tmp/bat-sfx'
rng = np.random.default_rng(7)

def T(d): return np.arange(int(d * SR)) / SR
def pad(x, n): return np.pad(x, (0, max(0, n - len(x))))[:n]
def bp(x, lo, hi, o=2): return signal.sosfilt(signal.butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return signal.sosfilt(signal.butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return signal.sosfilt(signal.butter(o, f, 'high', fs=SR, output='sos'), x)
def noise(d): return rng.standard_normal(int(d * SR))
def brown(d):
    w = np.cumsum(noise(d)); w = hp(w, 15); return w / (np.abs(w).max() + 1e-9)

def modes(freqs, decays, amps, d, jitter=0.0):
    t = T(d); y = np.zeros_like(t)
    for f, k, a in zip(freqs, decays, amps):
        f = f * (1 + rng.uniform(-jitter, jitter))
        y += a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / k)
    return y

def place(dst, src, at, gain=1.0):
    i = int(at * SR)
    if i >= len(dst): return
    n = min(len(src), len(dst) - i); dst[i:i + n] += gain * src[:n]

def click(width=0.0004):  # a contact: a very short, bright noise burst
    n = max(8, int(width * SR)); return noise(n / SR) * np.hanning(n)

def strike(exciter, body):  # exciter through a resonator: the struck object's response
    return signal.fftconvolve(exciter, body)[:len(body) + len(exciter)]

# ---- resonators
def glass_body(d=0.25, n=14, lo=1800, hi=9500, dec=(0.01, 0.07)):
    fs = np.sort(rng.uniform(lo, hi, n)); return modes(fs, rng.uniform(*dec, n), rng.uniform(0.3, 1, n) / np.sqrt(np.arange(1, n + 1)), d)
def steel_beam(f0=110, d=2.5, dec=1.4, n=7):
    r = [1, 2.756, 5.404, 8.933, 13.34, 18.64, 24.8][:n]   # free-free beam
    return modes([f0 * x for x in r], [dec / (1 + 0.35 * i) for i in range(n)], [1 / (1 + 0.6 * i) for i in range(n)], d, 0.01)
def plate(lo, hi, n, d, dec):
    fs = np.sort(rng.uniform(lo, hi, n)); return modes(fs, rng.uniform(dec * 0.4, dec, n), rng.uniform(0.2, 1, n) / np.sqrt(np.arange(1, n + 1)), d)

def thump(f=55, d=0.5, dec=0.12):
    t = T(d); fr = f * (1 + 0.8 * np.exp(-t / 0.02)); ph = 2 * np.pi * np.cumsum(fr) / SR
    return np.sin(ph) * np.exp(-t / dec) * (1 - np.exp(-t / 0.002))

def stickslip(d, rate0, rate1, body, jit=0.25, env=None):
    """Friction: the surfaces catch and let go, rate0 -> rate1 times a second, each release ringing the body."""
    x = np.zeros(int(d * SR)); t = 0.0
    while t < d:
        k = t / d; rate = rate0 + (rate1 - rate0) * k
        a = env(k) if env else 1.0
        i = int(t * SR); c = click(0.0003) * a * rng.uniform(0.5, 1.0)
        x[i:i + len(c)] += c[:len(x) - i]
        t += (1 / rate) * (1 + rng.uniform(-jit, jit))
    return signal.fftconvolve(x, body)[:len(x) + len(body)]

def grains(d, count, maker, shape=lambda k: 1.0, curve=1.0):
    y = np.zeros(int(d * SR) + SR)
    for i in range(count):
        at = d * (rng.uniform() ** curve); g = maker(); place(y, g, at, shape(at / d) * rng.uniform(0.3, 1))
    return y

# ---- spaces
def ir(rt60, d, lo=200, hi=7000, early=(), width=0.9):
    t = T(d); env = np.exp(-6.91 * t / rt60)
    out = []
    for ch in range(2):
        n = bp(noise(d), lo, hi) * env
        for at, g in early: place(n, np.array([1.0]), at + ch * 0.0013, g)
        out.append(n)
    L, R = out; M = (L + R) / 2; S = (L - R) / 2 * width
    L, R = M + S, M - S; nrm = np.abs(L).max(); return L / nrm, R / nrm
OPEN = ir(2.6, 3.4, 120, 5000, early=[(0.083, 0.5), (0.19, 0.35), (0.41, 0.22)])   # high up, city slapback
KITCHEN = ir(0.75, 1.2, 180, 9000, early=[(0.006, 0.6), (0.011, 0.5), (0.017, 0.35)])

def space(dry, room, wet=0.25, pan=0.0):
    L = signal.fftconvolve(dry, room[0])[:len(dry) + len(room[0])]
    R = signal.fftconvolve(dry, room[1])[:len(L)]
    d = pad(dry, len(L)); g = 1 / (np.abs(L).max() + 1e-9) * (np.abs(d).max() + 1e-9)
    l = d * (1 - pan) * 0.9 + L * g * wet; r = d * (1 + pan) * 0.9 + R * g * wet
    return np.stack([l, r], 1)

def write(name, st, peak_db=-3.0, tail=None):
    if tail: st = st[:int(tail * SR)]
    st = st / (np.abs(st).max() + 1e-9) * 10 ** (peak_db / 20)
    n = len(st); fade = int(0.05 * SR); st[-fade:] *= np.linspace(1, 0, fade)[:, None]
    # trim the silent end
    e = np.abs(st).max(1); last = np.nonzero(e > 10 ** (-60 / 20))[0]
    st = st[: (last[-1] + 1 if len(last) else n)]
    os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    wav = f'{TMP}/{name}.wav'; wavfile.write(wav, SR, (st * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/{name}.mp3'], check=True)
    print(f'{name:14s} {len(st) / SR:5.2f} s')

# ================================================================= the sounds
def glass_crack():   # a pane under load lets go: one sharp tick, then the crack runs, fast then slower
    d = 1.6; y = np.zeros(int(d * SR))
    place(y, strike(click(0.0006), glass_body(0.4, 18, 1500, 11000, (0.02, 0.12))), 0.0, 1.0)
    place(y, thump(90, 0.3, 0.05), 0.0, 0.35)
    t = 0.03
    for i in range(70):
        place(y, strike(click(0.00025), glass_body(0.12, 8, 2500, 12000, (0.004, 0.03))), t, 0.65 * np.exp(-t / 0.5) + 0.05)
        t += 0.004 + 0.02 * (t / d) ** 1.5 * rng.uniform(0.3, 2)
        if t > d - 0.2: break
    y += bp(noise(d), 3000, 9000) * np.exp(-T(d) / 0.25) * 0.02   # the fine crackle under it
    write('glass_crack', space(y, OPEN, 0.22, -0.1), -6)

def bolt_shear():    # a tensioned bolt snaps: a gunshot-sharp crack, the bolt rings, the frame booms
    d = 3.0; y = np.zeros(int(d * SR))
    place(y, click(0.0012) * 3, 0)
    place(y, strike(click(0.0005), plate(2400, 7800, 10, 0.9, 0.35)), 0, 0.7)     # the bolt head flying off
    place(y, steel_beam(146, 2.8, 1.6) * 0.7, 0.002)
    place(y, thump(48, 0.8, 0.2), 0.0, 0.9)
    place(y, bp(noise(0.5), 300, 3000) * np.exp(-T(0.5) / 0.06), 0, 0.5)
    for k in range(4):  # the bolt bouncing on the glass deck
        place(y, strike(click(0.0003), plate(2000, 8000, 8, 0.25, 0.08)), 0.55 + 0.32 * (0.7 ** k) * k + k * 0.12, 0.35 * 0.6 ** k)
    write('bolt_shear', space(y, OPEN, 0.3), -1)

def arc(seed):       # a light strip shorting: crackling arcs on the 50 Hz mains, a buzz, a fizz
    global rng; rng = np.random.default_rng(seed)
    d = 1.4; t = T(d); y = np.zeros(len(t))
    mains = np.abs(np.sin(2 * np.pi * 50 * t)) ** 6
    gate = (rng.uniform(size=len(t)) < 0.004 * mains).astype(float)
    crack = signal.fftconvolve(gate * rng.uniform(0.3, 1, len(t)), np.hanning(24) * rng.standard_normal(24))[:len(t)]
    env = np.clip(1 - t / d, 0, 1) ** 0.6 * (rng.uniform(size=len(t)) > 0)
    burst = np.repeat(rng.uniform(size=len(t) // 2400 + 1) > 0.35, 2400)[:len(t)].astype(float)
    burst = lp(burst, 60)
    y += hp(crack, 1200) * env * burst * 2.2
    y += hp(noise(d), 4000) * mains * env * burst * 0.25                       # fizz
    buzz = sum(np.sin(2 * np.pi * 100 * h * t) / h for h in range(1, 9)) * 0.06
    y += buzz * env * burst
    place(y, click(0.001) * 2, 0)
    rng = np.random.default_rng(7)
    return y

def sparks():
    write('arc_1', space(arc(1), OPEN, 0.2, 0.2), -4)
    write('arc_2', space(arc(2), KITCHEN, 0.25, -0.2), -4)

def strip_land():    # the light strip hits the glass deck and rattles
    d = 1.6; y = np.zeros(int(d * SR))
    place(y, strike(click(0.0008), plate(500, 4500, 14, 0.7, 0.18)), 0, 1)
    place(y, strike(click(0.0005), glass_body(0.3, 12)), 0, 0.6)
    place(y, thump(80, 0.3, 0.05), 0, 0.5)
    for k in range(6):
        place(y, strike(click(0.0003), plate(800, 5000, 8, 0.2, 0.06)), 0.12 + 0.11 * k + rng.uniform(0, 0.04), 0.5 * 0.7 ** k)
    write('strip_land', space(y, OPEN, 0.25, -0.2), -5)

def steel_impact(name, f0, size):   # a brace or roof rib comes down on the deck
    d = 3.2; y = np.zeros(int(d * SR))
    place(y, thump(42, 1.0, 0.28), 0, 1.0 * size)
    place(y, steel_beam(f0, 3.0, 1.8), 0.003, 0.8)
    place(y, bp(noise(0.6), 150, 2500) * np.exp(-T(0.6) / 0.08), 0, 0.7)             # crunch
    shards = grains(0.9, 40, lambda: strike(click(0.0002), glass_body(0.1, 6, 3000, 11000, (0.005, 0.03))), lambda k: (1 - k) ** 2, 1.6)
    place(y, shards, 0.02, 0.45)
    place(y, hp(brown(2.5), 30) * np.exp(-T(2.5) / 0.6) * 0.6 * size, 0)              # the span taking the load
    write(name, space(y, OPEN, 0.32), -1.5)

def metal_tear():    # the handrail tears out of its posts: rivets pop, the metal shrieks and lets go
    d = 1.8
    body = plate(600, 5200, 16, 0.08, 0.04)
    y = stickslip(d, 140, 420, body, 0.35, env=lambda k: np.sin(np.pi * min(1, k * 1.15)) ** 0.7)
    y = pad(y, int(2.6 * SR))
    for at in (0.05, 0.38, 0.71, 1.02, 1.3):   # rivets
        place(y, strike(click(0.0004), plate(2500, 8000, 8, 0.3, 0.1)), at, 0.9)
    place(y, steel_beam(210, 1.6, 0.9), 1.55, 0.6)
    place(y, thump(60, 0.4, 0.08), 1.55, 0.5)
    write('metal_tear', space(y, OPEN, 0.28, 0.15), -3)

def groan():         # the bearing gives: the whole span groans under its own weight
    d = 2.4; t = T(d)
    body = sum(signal.unit_impulse(1, 0) for _ in range(1))
    res = modes([92, 147, 233, 311, 402, 618], [0.25, 0.2, 0.15, 0.12, 0.1, 0.08], [1, 0.8, 0.6, 0.4, 0.3, 0.2], 0.5)
    y = stickslip(d, 18, 55, res, 0.4, env=lambda k: np.sin(np.pi * k) ** 0.8)
    y = pad(y, int(3.0 * SR)) + pad(lp(brown(d), 120) * np.sin(np.pi * t / d) * 0.4, int(3.0 * SR))
    write('groan', space(y, OPEN, 0.35), -3)

def collapse():      # the span goes: glass bursts from the side panes, steel folds, it all falls away into the street
    d = 5.5; t = T(d); y = np.zeros(int(d * SR))
    rumble = lp(brown(d), 160) * (np.minimum(1, t / 0.4) * np.exp(-np.maximum(0, t - 1.5) / 1.4))
    y += rumble * 0.9
    for at, g in ((0.0, 1), (0.25, 0.8), (0.6, 0.7)):
        place(y, grains(0.7, 160, lambda: strike(click(0.00025), glass_body(0.18, 8, 2200, 12000, (0.006, 0.05))), lambda k: (1 - k) ** 1.5, 2.0), at, 1.1 * g)
    for at, f0, g in ((0.1, 120, 1), (0.7, 96, 0.9), (1.3, 150, 0.7), (1.9, 84, 0.5)):
        place(y, steel_beam(f0, 2.5, 1.4), at, g); place(y, thump(40, 0.6, 0.18), at, g)
    tear = stickslip(1.5, 60, 200, plate(400, 3000, 12, 0.08, 0.05), 0.4, env=lambda k: np.sin(np.pi * k))
    place(y, tear, 0.4, 0.5)
    debris = grains(3.5, 120, lambda: strike(click(0.0004), plate(300, 6000, 6, 0.2, 0.05)), lambda k: (1 - k) ** 1.2, 1.3)
    place(y, debris, 0.3, 0.5)
    # it falls away from us: the top goes first
    fall = np.ones(len(y)); n0 = int(1.6 * SR); fall[n0:] = np.exp(-(np.arange(len(y) - n0) / SR) / 1.6)
    far = lp(y, 1800); k = np.clip((np.arange(len(y)) / SR - 1.5) / 2.0, 0, 1)
    y = (y * (1 - k) + far * k) * fall
    place(y, thump(32, 1.8, 0.6), 4.2, 0.35); place(y, lp(brown(1.8), 90) * np.exp(-T(1.8) / 0.5) * 0.28, 4.2)   # far below, the street
    write('collapse', space(y, OPEN, 0.4), -1)

def tray_crash():    # a sheet-metal tray hits the steel counter and the tiles, bounces, spins down
    d = 2.6; y = np.zeros(int(d * SR))
    body = lambda: plate(380, 6200, 22, 0.9, 0.45)
    place(y, strike(click(0.0007), body()), 0, 1)
    t, gap = 0.0, 0.16
    for k in range(5):
        t += gap; gap *= 0.62; place(y, strike(click(0.0004), body()), t, 0.7 * 0.65 ** k)
    # the wobble as it settles: faster and faster, quieter and quieter
    tt = T(1.2); ph = 2 * np.pi * np.cumsum(6 + 40 * (tt / 1.2) ** 2) / SR
    wob = (0.5 + 0.5 * np.sin(ph)) * np.exp(-tt / 0.45)
    ring = plate(500, 3000, 6, 1.2, 0.6)[:len(tt)] * wob
    place(y, ring, t + 0.02, 0.5)
    write('tray_crash', space(y, KITCHEN, 0.3, 0.1), -3)

def scrape():        # the cast-iron skillet slides across the steel top
    d = 0.9; body = plate(700, 4200, 12, 0.06, 0.03)
    y = stickslip(d, 260, 160, body, 0.5, env=lambda k: np.sin(np.pi * k) ** 0.5)
    y = y + pad(bp(noise(d), 800, 3500) * np.sin(np.pi * T(d) / d) * 0.03, len(y))
    write('scrape', space(y, KITCHEN, 0.25), -6)

def pipe_burst():    # the skillet slams the steam lever: a heavy clank, then steam roars out of the valve
    d = 2.6; t = T(d); y = np.zeros(len(t))
    place(y, strike(click(0.0008), plate(300, 3200, 14, 1.0, 0.4)), 0, 1)
    place(y, thump(70, 0.4, 0.07), 0, 0.6)
    jet = hp(noise(d), 2200) * 0.45 + bp(noise(d), 500, 2200) * 0.35 + lp(noise(d), 300) * 0.25
    turb = 1 + 0.35 * lp(noise(d), 12) / 0.1
    env = np.minimum(1, np.maximum(0, t - 0.04) / 0.06) * (0.75 + 0.25 * np.exp(-t / 0.3)) * np.minimum(1, (d - t) / 0.5)
    y += jet * np.clip(turb, 0.3, 1.8) * env * 0.5
    write('pipe_burst', space(y, KITCHEN, 0.22, -0.15), -2)

def peg_snap():      # the wooden peg gives: a dry wooden snap
    d = 0.6; y = np.zeros(int(d * SR))
    wood = modes([420, 980, 1650, 2400], [0.03, 0.02, 0.015, 0.01], [1, 0.7, 0.5, 0.3], 0.2, 0.05)
    place(y, strike(click(0.0005), wood), 0, 1); place(y, strike(click(0.0004), wood), 0.018, 0.7)
    place(y, bp(noise(0.08), 1500, 6000) * np.exp(-T(0.08) / 0.015), 0, 0.5)
    write('peg_snap', space(y, KITCHEN, 0.2), -6)

if __name__ == '__main__':
    for f in (glass_crack, bolt_shear, sparks, strip_land, lambda: steel_impact('brace_hit', 128, 1.0),
              lambda: steel_impact('rib_hit', 96, 1.2), metal_tear, groan, collapse, tray_crash, scrape, pipe_burst, peg_snap):
        f()
