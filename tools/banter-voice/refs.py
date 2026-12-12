# refs/joel|frank|claire.mp3 are teammate t4nu's ElevenLabs lines for them (branch tx4nu-dev, public/voices), joined.
# This script makes the one for the boy, who has none: Kokoro-82M (Apache 2.0) reads
# a neutral passage in a voice that fits each; make.py then clones these with Chatterbox for every line, with feeling.
# The boy is the man's voice raised by a third (ffmpeg asetrate=24000*1.32,atempo=0.85). Writes refs/<id>.wav; keep as mp3.
import os, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
k = Kokoro(os.environ.get('KOKORO_MODEL', 'kokoro-v1.0.onnx'), os.environ.get('KOKORO_VOICES', 'voices-v1.0.bin'))
T = "It was a long night, and the rain had not stopped since the evening. I kept telling myself it was nothing, just the wind against the glass. But then I heard it again, closer this time, and I knew something was wrong. Honestly, I just wanted to go home."
for name, voice, lang in [('joel','am_puck','en-us'),('frank','bm_george','en-gb'),('claire','bf_emma','en-gb'),('kid','am_echo','en-us')]:
    a, sr = k.create(T, voice=voice, speed=1.0, lang=lang); sf.write(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'refs', name + '.wav'), a, sr); print(name, len(a)/sr)
