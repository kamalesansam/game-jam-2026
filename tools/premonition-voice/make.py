# Death's voice. In a premonition Death itself speaks, as the villain: a few short lines over the film, while the
# captions under the picture carry the narration in silence.
# Text to speech is Kokoro-82M (Apache 2.0, runs offline, no account), voice am_onyx, slow. Then, to make it Death:
#   whisper()  a second copy of the line with its pitch taken out (every frequency keeps its loudness, its phase is
#              scrambled), so a breath says the same words on top of the voice
#   swell()    the line played backwards into the room and turned round again, so it breathes in before it speaks
#   fx.sh      drops the voice, lays the whisper over it, puts the swell in front and a dark room behind
#
#   python3 -m venv .venv && .venv/bin/pip install kokoro-onnx soundfile numpy
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
#   .venv/bin/python tools/premonition-voice/room.py            (once: makes the room's echo, room.wav)
#   .venv/bin/python tools/premonition-voice/make.py [--all]    (needs ffmpeg with rubberband)
#
# Lines are the "death" entries of src/story/voice-lines.json; the same words are in src/story/death.js, which plays
# the files from public/voices/death/<key>.mp3.
import json, os, re, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
VOICE, SPEED = 'am_onyx', 0.8

def key(text):   # same as src/story/voice-key.js
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text.lower()))[:60]

def whisper(x, n=1024, hop=256, seed=13):
    rng = np.random.default_rng(seed); w = np.hanning(n)
    x = np.concatenate([np.zeros(n), x, np.zeros(n)]); out = np.zeros(len(x))
    for i in range(0, len(x) - n, hop):
        mag = np.abs(np.fft.rfft(x[i:i + n] * w))
        out[i:i + n] += np.fft.irfft(mag * np.exp(2j * np.pi * rng.random(len(mag)))) * w
    out = out[n:-n]
    return out / (np.abs(out).max() + 1e-9) * np.abs(x).max()

LEAD = 0.9   # seconds of breath before the first word (fx.sh starts the voice this late)
def swell(x, sr):   # the line backwards into the room, turned round again: the room's echo arrives before the words
    ir = sf.read(os.path.join(HERE, 'room.wav'))[0][:, 0]
    y = np.concatenate([np.zeros(int(LEAD * sr)), x])[::-1]
    n = len(y) + len(ir)
    out = np.fft.irfft(np.fft.rfft(y, n) * np.fft.rfft(ir, n), n)[:len(y)][::-1]
    return out / (np.abs(out).max() + 1e-9) * np.abs(x).max()

lines = [l for l in json.load(open(os.path.join(ROOT, 'src/story/voice-lines.json'))) if l['speaker'] == 'death']
out = os.path.join(ROOT, 'public/voices/death'); os.makedirs(out, exist_ok=True)
tts = Kokoro(os.environ.get('KOKORO_MODEL', 'kokoro-v1.0.onnx'), os.environ.get('KOKORO_VOICES', 'voices-v1.0.bin'))
made = 0
for l in lines:
    f = os.path.join(out, key(l['text']) + '.mp3')
    if os.path.exists(f) and '--all' not in sys.argv: continue
    audio, sr = tts.create(l.get('say', l['text']), voice=VOICE, speed=SPEED, lang='en-us')
    with tempfile.TemporaryDirectory() as d:
        v, w, b = os.path.join(d, 'v.wav'), os.path.join(d, 'w.wav'), os.path.join(d, 'b.wav')
        x = np.asarray(audio, dtype=float)
        sf.write(v, x, sr); sf.write(w, whisper(x), sr); sf.write(b, swell(x, sr), sr)
        subprocess.run([os.path.join(HERE, 'fx.sh'), v, w, b, f, os.path.join(HERE, 'room.wav')], check=True)
    made += 1; print(l['text'])
print(made, 'lines made for Death.')
