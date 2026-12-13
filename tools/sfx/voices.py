"""The people's own voices: screams (a death in play, or seeing it come) and gasps (the last-moment escape).
Real recordings from Freesound, every one Creative Commons 0 (checked on each sound's own page, 12 Dec 2026), listed in
CREDITS.md. This fetches Freesound's 128 kbps preview of each (no account needed) into assets-src/sfx/voices, cuts the
silence off both ends, fades the last 60 ms, sets the level, and writes public/sfx/<name>.mp3.
src/engine/react.js plays them: react(actor, 'scream') or react(actor, 'gasp').

  python3 -I tools/sfx/voices.py      (needs ffmpeg and the network)
"""
import os, subprocess, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC, OUT = (os.path.join(ROOT, p) for p in ('assets-src/sfx/voices', 'public/sfx'))

# name: (Freesound id, peak dB)
VOICES = {
    'scream_f_1': (400183, -2), 'scream_f_2': (844112, -2), 'scream_f_3': (609973, -2),
    'scream_m_1': (257691, -2), 'scream_m_2': (249791, -2),
    'gasp_f_1': (343878, -7),
    'gasp_m_1': (401333, -7), 'gasp_m_2': (344417, -7),
}

def fetch(sound):
    """Freesound's preview address needs the uploader's id: read it off the sound's page."""
    path = f'{SRC}/{sound}.mp3'
    if os.path.exists(path): return path
    os.makedirs(SRC, exist_ok=True)
    ua = {'User-Agent': 'Mozilla/5.0'}
    page = urllib.request.urlopen(urllib.request.Request(f'https://freesound.org/s/{sound}/', headers=ua), timeout=60).read().decode('utf8', 'replace')
    mp3 = page.split(f'https://cdn.freesound.org/previews/{sound // 1000}/{sound}_')[1].split('-')[0]
    url = f'https://cdn.freesound.org/previews/{sound // 1000}/{sound}_{mp3}-hq.mp3'
    open(path, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=ua), timeout=60).read())
    return path

def loudest(path):
    vol = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(vol.split('max_volume:')[1].split('dB')[0])

def make(name, sound, peak):
    src, tmp = fetch(sound), f'/tmp/{name}.wav'
    # bring it up to full level first (some are recorded very quietly), then cut the silence off both ends
    # (below -34 dB), with a 5 ms fade in and a 60 ms fade out so nothing clicks
    trim = (f'volume={-1 - loudest(src):.2f}dB,silenceremove=start_periods=1:start_threshold=-34dB:start_silence=0.01,areverse,'
            'silenceremove=start_periods=1:start_threshold=-34dB:start_silence=0.03,afade=t=in:d=0.06,areverse,afade=t=in:d=0.005')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-af', trim, '-ar', '44100', '-ac', '1', tmp], check=True)
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-af', f'volume={peak - loudest(tmp):.2f}dB', '-c:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/{name}.mp3'], check=True)
    print(name)

for name, (sound, peak) in VOICES.items(): make(name, sound, peak)
