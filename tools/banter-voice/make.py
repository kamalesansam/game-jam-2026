# Voices for the talk that had none, said with feeling: the leads after a vision (src/story/banter.js), getting people off
# the skywalk and their answers (escort-lines.js), and talking to Grace (kitchen-lines.js). Each line is said by
# Chatterbox (Resemble AI, MIT, runs offline), cloned from the speaker's own voice: Sam, Tanu and Grace from their
# ElevenLabs lines in git (tools/voices.mjs: Liam, Sarah, Lily), the others from refs/<id>.mp3 (refs.py, Kokoro).
# mood sets how hard the feeling is pushed: shaken (just saw a death) > scared > urgent > calm.
# Every take is checked with a speech recogniser (faster-whisper) and made again if the words come out wrong.
#
#   python3 -m venv ~/cbx && ~/cbx/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch torchaudio
#   ~/cbx/bin/pip install chatterbox-tts faster-whisper
#   ~/cbx/bin/python tools/banter-voice/make.py [speaker ...] [--all]   (needs node and ffmpeg; ~20 s a line on 4 CPUs.
#   Run one at a time: two at once are ten times slower.) ONLY='a|b' makes just the lines containing a or b;
#   SRC=escort,kitchen makes just those sets, in that order.
import json, os, re, subprocess, sys, tempfile, difflib
import numpy as np, torch, torchaudio as ta

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
again = '--all' in sys.argv
who_list = [a for a in sys.argv[1:] if not a.startswith('--')]
torch.set_num_threads(int(os.environ.get('THREADS', '4')))
MOOD = {'shaken': (0.95, 0.3), 'scared': (0.85, 0.35), 'urgent': (0.7, 0.4), 'calm': (0.5, 0.5)}

def key(text):   # same as src/story/voice-key.js
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', text.lower()))[:60]
def words(t): return re.sub(r'[^a-z ]+', ' ', t.lower().replace("'", '')).split()

lines = json.loads(subprocess.run(['node', os.path.join(HERE, 'lines.mjs')], capture_output=True, text=True, check=True).stdout)
# EXTRA=a.json,b.json adds more lines (a level's LINES, dumped as JSON), tagged src 'level'
for f in filter(None, os.environ.get('EXTRA', '').split(',')): lines += [{**l, 'src': 'level'} for l in json.load(open(f))]
who_list = who_list or sorted({l['speaker'] for l in lines})
path = lambda l: os.path.join(ROOT, 'public/voices', l['speaker'], key(l['text']) + '.mp3')
todo = [l for w in who_list for l in lines if l['speaker'] == w and (again or not os.path.exists(path(l)))]
if os.environ.get('SRC'): todo = [l for s in os.environ['SRC'].split(',') for l in todo if l['src'] == s]   # e.g. SRC=escort,kitchen
if os.environ.get('ONLY'): todo = [l for l in todo if any(w in l['text'] for w in os.environ['ONLY'].split('|'))]
if not todo: sys.exit(0)

from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
tts = ChatterboxTTS.from_pretrained(device='cpu')
asr = WhisperModel('small.en', device='cpu', compute_type='int8')

def reference(who, d):
    """the speaker's own voice: their ElevenLabs lines (src/story/voice-lines.json), or refs/<who>.mp3"""
    eleven = json.load(open(os.path.join(ROOT, 'src/story/voice-lines.json')))
    files = [p for p in (os.path.join(ROOT, 'public/voices', who, key(l['text']) + '.mp3') for l in eleven if l['speaker'] == who) if os.path.exists(p)]
    files = files or [os.path.join(HERE, 'refs', who + '.mp3')]
    ref = os.path.join(d, who + '.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *sum((['-i', f] for f in files), []), '-filter_complex',
                    ''.join(f'[{i}:a]' for i in range(len(files))) + f'concat=n={len(files)}:v=0:a=1', '-ac', '1', '-ar', '24000', ref], check=True)
    return ref

with tempfile.TemporaryDirectory() as d:
    refs = {}
    for l in todo:
        text, who = l['text'], l['speaker']
        if who not in refs: refs[who] = reference(who, d)
        os.makedirs(os.path.dirname(path(l)), exist_ok=True)
        ex, cfg = MOOD.get(l.get('mood'), MOOD['urgent'])
        best = None
        for take in range(3):
            torch.manual_seed(7 + take * 101 + len(text))
            w = tts.generate(text, audio_prompt_path=refs[who], exaggeration=ex, cfg_weight=cfg, temperature=0.8)
            raw = os.path.join(d, 'raw.wav'); ta.save(raw, w, tts.sr)
            pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', raw, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
            heard = ' '.join(s.text for s in asr.transcribe(np.frombuffer(pcm, np.float32))[0])
            score = difflib.SequenceMatcher(None, words(text), words(heard)).ratio()
            if not best or score > best[0]: best = (score, w, heard)
            if score >= 0.88: break
        score, w, heard = best
        ta.save(raw, w, tts.sr)
        # trim the silence at both ends, then the same loudness as the other voices (about -17 LUFS)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af',
                        'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,'
                        'highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=11,aresample=44100', '-ac', '1', '-b:a', '128k', path(l)], check=True)
        print(f'{who} {score:.2f} | {text} | heard: {heard.strip()}', flush=True)
