# The leads' voices for the banter after a vision (src/story/banter.js): Sam and Tanu each say every line, so either can be
# the one who saw it. Their voices elsewhere are ElevenLabs (tools/voices.mjs, Liam and Sarah). There was no ElevenLabs
# key for these, so the lines are spoken by Chatterbox (Resemble AI, MIT, runs offline), cloned from each lead's existing
# lines in public/voices/<lead>/ so they sound like the same people, and pushed hard into fear for the one who saw it.
# Every take is checked with a speech recogniser (faster-whisper) and made again if the words come out wrong.
#
#   python3 -m venv ~/cbx && ~/cbx/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch torchaudio
#   ~/cbx/bin/pip install chatterbox-tts faster-whisper
#   ~/cbx/bin/python tools/banter-voice/make.py sam|tanu [--all]     (needs node and ffmpeg; ~20 s a line on a CPU)
import json, os, re, subprocess, sys, tempfile, difflib
import numpy as np, torch, torchaudio as ta

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
who = sys.argv[1]; again = '--all' in sys.argv
torch.set_num_threads(int(os.environ.get('THREADS', '2')))

def key(text):   # same as src/story/voice-key.js
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text.lower()))[:60]
def words(t): return re.sub(r'[^a-z ]+', ' ', t.lower().replace("'", '')).split()

lines = json.loads(subprocess.run(['node', os.path.join(HERE, 'lines.mjs')], capture_output=True, text=True, check=True).stdout)
out = os.path.join(ROOT, 'public/voices', who); os.makedirs(out, exist_ok=True)
todo = [l for l in lines if again or not os.path.exists(os.path.join(out, key(l['text']) + '.mp3'))]
if os.environ.get('ONLY'): todo = [l for l in todo if any(w in l['text'] for w in os.environ['ONLY'].split('|'))]   # a few lines first, for a sample
if not todo: sys.exit(0)

from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
tts = ChatterboxTTS.from_pretrained(device='cpu')
asr = WhisperModel('small.en', device='cpu', compute_type='int8')

with tempfile.TemporaryDirectory() as d:
    # the reference: every line this lead already has (about 24 s), one after another
    olds = sorted(f for f in os.listdir(out) if f.endswith('.mp3') and f[:-4] not in {key(l['text']) for l in lines})
    ref = os.path.join(d, 'ref.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *sum((['-i', os.path.join(out, f)] for f in olds), []), '-filter_complex',
                    ''.join(f'[{i}:a]' for i in range(len(olds))) + f'concat=n={len(olds)}:v=0:a=1', '-ac', '1', '-ar', '24000', ref], check=True)
    for l in todo:
        text = l['text']
        # the one who saw it: as shaken as the model goes; the other: urgent but steadier
        ex, cfg = (0.95, 0.3) if l['shaken'] else (0.6, 0.45)
        best = None
        for take in range(4):
            torch.manual_seed(7 + take * 101 + len(text))
            w = tts.generate(text, audio_prompt_path=ref, exaggeration=ex, cfg_weight=cfg, temperature=0.8)
            raw = os.path.join(d, 'raw.wav'); ta.save(raw, w, tts.sr)
            pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', raw, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
            heard = ' '.join(s.text for s in asr.transcribe(np.frombuffer(pcm, np.float32))[0])
            score = difflib.SequenceMatcher(None, words(text), words(heard)).ratio()
            if not best or score > best[0]: best = (score, w, heard)
            if score >= 0.93: break
        score, w, heard = best
        ta.save(raw, w, tts.sr)
        f = os.path.join(out, key(text) + '.mp3')
        # trim the silence at both ends, then the same loudness as the leads' other lines (about -17 LUFS)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af',
                        'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,'
                        'highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=11,aresample=44100', '-ac', '1', '-b:a', '128k', f], check=True)
        print(f'{who} {score:.2f} | {text} | heard: {heard.strip()}', flush=True)
