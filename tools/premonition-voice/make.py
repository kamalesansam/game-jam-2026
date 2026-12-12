# Death's voice. In a premonition Death itself speaks, as the villain: a few short lines whispered over the film, while
# the captions under the picture carry the narration in silence. It is a haunted whisper: no voice in it at all, only breath.
#
# Text to speech is Kokoro-82M (Apache 2.0, runs offline, no account), voice af_nicole, which already speaks slowly and
# close, the way people whisper. Then, to make it a ghost:
#   whisper()  takes the voice out. For every 5 ms it keeps the shape of the mouth (the smooth outline of the spectrum,
#              by its cepstrum) and throws away the pitch, then blows noise through that shape: the same words, as breath.
#              shift moves the mouth's resonances down or up, so the same line can be whispered by a bigger throat.
#   the mix    three of them say each line: one in the middle, a deeper one a moment later on the left, a thin one
#              later still on the right. They never quite agree, which is what makes it haunted.
#   swell()    the line played backwards into the room and turned round again, so the room breathes in before it speaks
#   fx.sh      takes the rumble out, adds air, puts a dark room behind it, sets the loudness
#
#   python3 -m venv .venv && .venv/bin/pip install kokoro-onnx soundfile numpy
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
#   .venv/bin/python tools/premonition-voice/room.py            (once: makes the room's echo, room.wav)
#   .venv/bin/python tools/premonition-voice/make.py [--all]    (needs ffmpeg)
#
# Lines are the "death" entries of src/story/voice-lines.json; the same words are in the films (skywalk-talk.js,
# premo-kitchen.js), and src/story/death.js plays the files from public/voices/death/<key>.mp3.
import json, os, re, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
VOICE, SPEED = 'af_nicole', 0.92
LEAD, PAD = 0.7, 2.0            # seconds of breath before the first word, and of room after the last (death.js: TAIL)
N, HOP = 1024, 128              # at 24 kHz: 43 ms windows, a new one every 5 ms
WIN = np.hanning(N)
P = {
    # who whispers: (mouth shift, seconds late, loudness, how far left (-1) or right (1)). The two at the sides are
    # kept well under the one in the middle: any louder and the words blur (checked with a speech recogniser).
    'ghosts': [(0.90, 0.0, 1.0, 0.0), (0.80, 0.07, 0.3, -0.8), (1.03, 0.13, 0.25, 0.8)],
    'tilt': 0.6,      # a voice is strongest low down, breath is not: how hard to lean the spectrum up (1 = 6 dB an octave)
    'after': 0.0,     # how much of the backwards breath stays once the first word has begun: none, it smears the words
    'wet': 0.5,       # how much room
}

def key(text):   # same as src/story/voice-key.js
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text.lower()))[:60]

def stft(x):
    x = np.concatenate([np.zeros(N), x, np.zeros(N)])
    return np.array([np.fft.rfft(x[i:i + N] * WIN) for i in range(0, len(x) - N, HOP)]), len(x)

def istft(S, n):
    out, norm = np.zeros(n), np.zeros(n)
    for k, i in enumerate(range(0, n - N, HOP)):
        out[i:i + N] += np.fft.irfft(S[k]) * WIN; norm[i:i + N] += WIN ** 2
    return (out / np.maximum(norm, 1e-6))[N:-N]

def whisper(x, shift=1.0, seed=1, tilt=0.0, lifter=36, sr=24000):
    S, n = stft(x)
    cep = np.fft.irfft(np.log(np.abs(S) + 1e-7), axis=1)
    cep[:, lifter:-lifter] = 0                       # the fine comb in the spectrum is the pitch: drop it
    env = np.exp(np.fft.rfft(cep, axis=1).real)      # what is left is the mouth
    k = np.arange(env.shape[1])
    if shift != 1.0: env = np.array([np.interp(k / shift, k, e, right=e[-1] * 0.1) for e in env])
    if tilt: env = env * np.clip(k * sr / N / 1000, 0.25, 5) ** tilt
    breath, _ = stft(np.random.default_rng(seed).standard_normal(n - 2 * N))
    return istft(breath / np.sqrt((WIN ** 2).sum()) * env, n)

def swell(x, sr):
    ir = sf.read(os.path.join(HERE, 'room.wav'))[0][:, 0]
    y = x[::-1]; n = len(y) + len(ir)
    return np.fft.irfft(np.fft.rfft(y, n) * np.fft.rfft(ir, n), n)[:len(y)][::-1]

def render(x, sr, f, p=P):
    total = int((LEAD + PAD) * sr) + len(x)
    dry = np.zeros((total, 2)); mid = np.zeros(total)
    for i, (shift, late, gain, side) in enumerate(p['ghosts']):
        w = whisper(x, shift, seed=11 + i, tilt=p['tilt'], sr=sr); w *= gain / (np.abs(w).max() + 1e-9)
        at = int((LEAD + late) * sr)
        dry[at:at + len(w), 0] += w * np.sqrt((1 - side) / 2); dry[at:at + len(w), 1] += w * np.sqrt((1 + side) / 2)
        if i == 0: mid[at:at + len(w)] = w
    breath = swell(mid, sr); breath *= 0.5 / (np.abs(breath).max() + 1e-9)
    t = np.arange(total) / sr
    breath *= p['after'] + (1 - p['after']) * np.clip((LEAD + 0.12 - t) / 0.12, 0, 1)   # full until the first word
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, 'dry.wav'), os.path.join(d, 'swell.wav')
        sf.write(a, dry * 0.7, sr); sf.write(b, breath, sr)
        subprocess.run([os.path.join(HERE, 'fx.sh'), a, b, f, os.path.join(HERE, 'room.wav'), str(p['wet'])], check=True)

if __name__ == '__main__':
    lines = [l for l in json.load(open(os.path.join(ROOT, 'src/story/voice-lines.json'))) if l['speaker'] == 'death']
    out = os.path.join(ROOT, 'public/voices/death'); os.makedirs(out, exist_ok=True)
    tts = Kokoro(os.environ.get('KOKORO_MODEL', 'kokoro-v1.0.onnx'), os.environ.get('KOKORO_VOICES', 'voices-v1.0.bin'))
    made = 0
    for l in lines:
        f = os.path.join(out, key(l['text']) + '.mp3')
        if os.path.exists(f) and '--all' not in sys.argv: continue
        audio, sr = tts.create(l.get('say', l['text']), voice=VOICE, speed=SPEED, lang='en-us')
        render(np.asarray(audio, dtype=float), sr, f)
        made += 1; print(l['text'])
    print(made, 'lines made for Death.')
