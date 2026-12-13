"""Cuts and layers the recorded sound effects into the game's files (public/sfx). The recordings are from Pixabay (Pixabay Content License), listed in CREDITS.md, and are
kept out of the repository in assets-src/sfx as <pixabay id>.mp3.

  python3 -I tools/sfx/build.py      (needs ffmpeg)
"""
import os, subprocess
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC, OUT = (os.path.join(ROOT, p) for p in ('assets-src/sfx', 'public/sfx'))

def cut(i, a, b, extra=''):   # one layer: source i from a to b seconds, faded at both ends
    d = b - a
    return f"[{i}]atrim={a}:{b},asetpts=PTS-STARTPTS,afade=t=in:d=0.004,afade=t=out:st={max(0, d - min(0.35, d / 3)):.3f}:d={min(0.35, d / 3):.3f}{extra}"

def make(name, sources, layers, peak=-2.0, tail=''):
    """layers: (source index, from, to, delay s, gain dB, extra filters)"""
    ins = []
    for s in sources: ins += ['-i', f'{SRC}/{s}.mp3']
    parts, tags = [], []
    for k, (i, a, b, delay, gain, extra) in enumerate(layers):
        parts.append(f"{cut(i, a, b, extra)},volume={gain}dB,adelay={int(delay * 1000)}:all=1[l{k}]"); tags.append(f'[l{k}]')
    mix = f"{''.join(tags)}amix=inputs={len(tags)}:normalize=0:dropout_transition=0{tail}[m]"
    tmp = f'/tmp/{name}.wav'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *ins, '-filter_complex', ';'.join(parts + [mix]), '-map', '[m]', '-ar', '44100', '-ac', '2', tmp], check=True)
    vol = subprocess.run(['ffmpeg', '-hide_banner', '-i', tmp, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    mx = float(vol.split('max_volume:')[1].split('dB')[0])
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-af', f'volume={peak - mx:.2f}dB', '-c:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/{name}.mp3'], check=True)
    print(name)

LOW = ',lowpass=f=3500'
# ---- the skywalk
make('glass_crack', [504028], [(0, 0, 1.3, 0, 0, '')], -4)
# two single ticks out of the same recording: the crack running on a few centimetres while you are on the glass
for n, (a, b) in enumerate([(0.832, 0.905), (0.912, 0.975)], 1): make(f'glass_tick_{n}', [504028], [(0, a, b, 0, 0, '')], -6)
make('bolt_shear', [606770, 450251], [(0, 0, 1.07, 0, 0, ''), (1, 0, 2.2, 0.01, -4, '')], -1)
make('arc_1', [404229], [(0, 0, 1.6, 0, 0, '')], -5)
make('strip_land', [504033, 606770], [(0, 0, 1.8, 0, 0, ''), (1, 0, 0.8, 0, -8, '')], -4)
make('brace_hit', [351841, 450251], [(0, 0.05, 1.25, 0, 0, ''), (1, 0, 2.4, 0.02, -5, LOW)], -1)
make('rib_hit', [351841, 106063], [(0, 1.1, 3.6, 0, 0, ''), (1, 1.0, 3.5, 0, -8, '')], -1)
make('metal_tear', [323864], [(0, 1.0, 3.55, 0, 0, '')], -3)
make('groan', [511322, 106063], [(0, 3.0, 5.8, 0, 0, ''), (1, 0.5, 3.3, 0, -10, '')], -3)
# the span goes: the collapse itself, glass bursting from the side panes, steel folding, the ground-shaking rumble under it
make('collapse', [384812, 379298, 631488, 363167, 351841, 106063],
     [(0, 0, 5.4, 0, 0, ''), (1, 1.2, 7.0, 0.3, -3, ''), (2, 0, 4.0, 0, -4, ''), (3, 0, 1.45, 0.7, -6, ''), (4, 1.1, 4.5, 0.5, -5, ''), (5, 0, 6.9, 0, -2, '')],
     -0.5, tail=',afade=t=out:st=4.6:d=2.4')
# ---- the kitchen
make('arc_2', [6130], [(0, 0.1, 1.6, 0, 0, '')], -5)
make('tray_crash', [104527], [(0, 0.35, 1.5, 0, 0, '')], -3)
make('scrape', [323864], [(0, 1.0, 1.75, 0, 0, ',highpass=f=500')], -9)
make('pipe_burst', [606770, 29600], [(0, 0, 1.07, 0, 0, ''), (1, 6.4, 9.4, 0.06, -3, '')], -2)
make('peg_snap', [493327], [(0, 0.48, 1.0, 0, 0, '')], -5)

# ---- the rain: 45 s of gentle rain on a window, its last 3 s crossfaded into its first 3 s so it loops with no seam
import array, math, re
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', '30', '-t', '48', '-i', f'{SRC}/rain.mp3', '-af', 'highpass=f=120,lowpass=f=7000',
                      '-ac', '2', '-ar', '44100', '-f', 's16le', '-'], capture_output=True, check=True).stdout
pcm = array.array('h'); pcm.frombytes(raw[:len(raw) // 4 * 4])
n = 3 * 44100 * 2; body = pcm[n:]
for k in range(n):
    u = (k // 2) / (n // 2); i = len(body) - n + k
    body[i] = int(body[i] * math.cos(u * math.pi / 2) + pcm[k] * math.sin(u * math.pi / 2))
data = body.tobytes(); pipe = ['-f', 's16le', '-ac', '2', '-ar', '44100', '-i', '-']
meas = subprocess.run(['ffmpeg', '-hide_banner', *pipe, '-af', 'ebur128', '-f', 'null', '-'], input=data, capture_output=True).stderr.decode()
now = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', meas)[-1])
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *pipe, '-af', f'volume={-26 - now:.2f}dB,alimiter=limit=0.7', '-c:a', 'libmp3lame', '-b:a', '112k', f'{OUT}/rain.mp3'], input=data, check=True)
print('rain', round(len(body) / 2 / 44100, 4), 's')
