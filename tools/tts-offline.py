"""Make the offline voice lines: text to speech with Kokoro-82M (Apache 2.0), run through kokoro-onnx.

Usage: python tts-offline.py VOICE_LINES_JSON MISSING_LIST MODEL_ONNX VOICES_BIN OUT_DIR

MISSING_LIST holds one "speaker key" line per clip that has no audio yet. Each clip is written to
OUT_DIR/<speaker>/<key>.mp3, the path the game loads (src/story/talk.js, key from src/story/voice-key.js).
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

# Stand-in voices. Each one keeps the gender, age and accent of the ElevenLabs voice it replaces.
VOICE = {
    'sam': 'am_liam',             # was ElevenLabs Liam
    'tanu': 'af_sarah',           # was ElevenLabs Sarah
    'grace': 'bf_lily',           # was ElevenLabs Lily
    'joel': 'am_michael',         # was ElevenLabs Chris
    'frank': 'am_onyx',           # was ElevenLabs Bill
    'claire': 'bf_alice',         # was ElevenLabs Alice
    'stranger_strip': 'af_bella',   # Meera
    'stranger_brace': 'am_adam',    # Ravi
    'stranger_rail': 'bm_daniel',   # Joseph
    'stranger_rib': 'af_river',     # Ana
}
SPEED = 0.95

def key(text):  # the same slug as src/story/voice-key.js
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')[:60]

def main(lines_path, missing_path, model, voices, out_dir):
    lines = json.load(open(lines_path, encoding='utf-8'))
    text_for = {}
    for e in lines:
        text_for.setdefault((e['speaker'], key(e['text'])), e['text'])
    kokoro = Kokoro(model, voices)
    available = set(kokoro.get_voices())
    jobs = [l.split() for l in open(missing_path, encoding='utf-8').read().splitlines() if l.strip()]
    print('clips to make:', len(jobs), flush=True)
    for speaker, k in jobs:
        text = text_for[(speaker, k)]          # KeyError means the list and the JSON disagree
        voice = VOICE[speaker]
        assert voice in available, voice
        lang = 'en-gb' if voice.startswith('b') else 'en-us'
        samples, rate = kokoro.create(text, voice=voice, speed=SPEED, lang=lang)
        samples = np.asarray(samples, dtype=np.float32)
        seconds = len(samples) / rate
        peak = float(np.max(np.abs(samples))) if len(samples) else 0.0
        if seconds < 0.3 or peak < 0.02:
            raise SystemExit(f'silent or too short: {speaker} {k} ({seconds:.2f}s, peak {peak:.3f})')
        out = os.path.join(out_dir, speaker, k + '.mp3')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, 'clip.wav')
            sf.write(wav, samples, rate, subtype='PCM_16')
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '44100',
                            '-codec:a', 'libmp3lame', '-b:a', '128k', out], check=True)
        print(f'{speaker}\t{voice}\t{seconds:.2f}s\t{k}', flush=True)

if __name__ == '__main__':
    main(*sys.argv[1:6])
