# The premonition's voice: a quiet, low narrator who reads the captions under each premonition film.
# Text to speech is Kokoro-82M (Apache 2.0, runs offline, no account), voice bf_emma, a little slow; then fx.sh
# lowers it a touch, lays a faint voice an octave-ish below it and puts it in a dark room, so it sounds like
# something remembered rather than someone in the scene. Eerie, never a monster voice.
#
#   python3 -m venv .venv && .venv/bin/pip install kokoro-onnx soundfile numpy
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
#   curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
#   .venv/bin/python tools/premonition-voice/room.py            (once: makes the room's echo, room.wav)
#   .venv/bin/python tools/premonition-voice/make.py [--all]    (needs ffmpeg with rubberband)
#
# Lines are the "premonition" entries of src/story/voice-lines.json ("say" is how to speak a line whose caption has
# a clock time in it). Files go to public/voices/premonition/<key>.mp3, which src/story/captions.js plays.
import json, os, re, subprocess, sys, tempfile
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
VOICE, SPEED = 'bf_emma', 0.88

def key(text):   # same as src/story/voice-key.js
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text.lower()))[:60]

lines = [l for l in json.load(open(os.path.join(ROOT, 'src/story/voice-lines.json'))) if l['speaker'] == 'premonition']
out = os.path.join(ROOT, 'public/voices/premonition'); os.makedirs(out, exist_ok=True)
tts = Kokoro(os.environ.get('KOKORO_MODEL', 'kokoro-v1.0.onnx'), os.environ.get('KOKORO_VOICES', 'voices-v1.0.bin'))
made = 0
for l in lines:
    f = os.path.join(out, key(l['text']) + '.mp3')
    if os.path.exists(f) and '--all' not in sys.argv: continue
    audio, sr = tts.create(l.get('say', l['text']), voice=VOICE, speed=SPEED, lang='en-gb')
    with tempfile.NamedTemporaryFile(suffix='.wav') as w:
        sf.write(w.name, audio, sr)
        subprocess.run([os.path.join(HERE, 'fx.sh'), w.name, f, os.path.join(HERE, 'room.wav')], check=True)
    made += 1; print(l['text'])
print(made, 'premonition voice files made.')
