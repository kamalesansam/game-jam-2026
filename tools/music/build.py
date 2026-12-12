"""Turns the music tracks (Pixabay, credited in CREDITS.md, kept in assets-src/music) into the game's loops in
public/music. Each track's last 5 s are crossfaded into its first 5 s, so it loops with no seam, and it is set to a
quiet level so it sits under the rain, the effects and the voices.

  python3 -I tools/music/build.py      (needs ffmpeg)
"""
import array, math, os, re, subprocess
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC, OUT = os.path.join(ROOT, 'assets-src/music'), os.path.join(ROOT, 'public/music')
SR, X = 44100, 5
TRACKS = (('menu', -19), ('kitchen', -18), ('skywalk', -17), ('kitchen_dread', -17), ('studio', -17), ('gym', -17), ('carpark', -17))   # lift.mp3 is not here: it is written by compose.py
for name, lufs in TRACKS:
    # drop the silence at both ends first, so the loop point is in the music
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{SRC}/{name}.mp3', '-af',
                          'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse',
                          '-ac', '2', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    pcm = array.array('h'); pcm.frombytes(raw[:len(raw) // 4 * 4])
    n = X * SR * 2; body = pcm[n:]
    for k in range(n):   # equal power: the end fades out as the start fades in
        u = (k // 2) / (n // 2); i = len(body) - n + k
        body[i] = max(-32768, min(32767, int(body[i] * math.cos(u * math.pi / 2) + pcm[k] * math.sin(u * math.pi / 2))))
    data = body.tobytes(); pipe = ['-f', 's16le', '-ac', '2', '-ar', str(SR), '-i', '-']
    meas = subprocess.run(['ffmpeg', '-hide_banner', *pipe, '-af', 'ebur128', '-f', 'null', '-'], input=data, capture_output=True).stderr.decode()
    now = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', meas)[-1])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *pipe, '-af', f'volume={lufs - now:.2f}dB', '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/{name}.mp3'], input=data, check=True)
    print(name, round(len(body) / 2 / SR, 4), 's')
