"""Make the voice clips for the game with Kokoro-82M text to speech (Apache 2.0), through kokoro-onnx.

One command, from the repo root:

    python3 tools/tts-offline.py            make the clips that are new or changed, and record them
    python3 tools/tts-offline.py --dry-run  list what would be made, and change nothing

Each line in src/story/voice-lines.json is {speaker, text}. Its clip is public/voices/<speaker>/<key>.mp3,
where <key> is the file name from src/story/voice-key.js; the game loads the clip by that path (src/story/talk.js).
A clip is made when it is missing, or when its line's text or voice changed since it was made. The manifest
tools/voice-manifest.json keeps a fingerprint for each clip. A clip on disk that the manifest does not know is
kept as it is and recorded. Clips that no line uses are listed, never deleted.

Setup, once per machine: pip install kokoro-onnx onnxruntime soundfile numpy, and ffmpeg on PATH.
The model files are kokoro-v1.0.onnx and voices-v1.0.bin (release model-files-v1.0 of
github.com/thewh1teagle/kokoro-onnx). They are read from KOKORO_DIR, default /mnt/project-files/kokoro.
--fetch downloads any that are missing and checks them against the SHA-256 values below. Use it only when
the user has approved that download.

Another checkout: --root DIR runs on a folder that holds src/story/voice-lines.json and public/voices.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

SPEED = 0.95
# Stand-in Kokoro voices. Each keeps the gender, age and accent of the ElevenLabs voice it replaces.
VOICE = {
    'sam': 'am_liam',               # was ElevenLabs Liam
    'tanu': 'af_sarah',             # was ElevenLabs Sarah
    'grace': 'bf_lily',             # was ElevenLabs Lily
    'joel': 'am_michael',           # was ElevenLabs Chris
    'frank': 'am_onyx',             # was ElevenLabs Bill
    'claire': 'bf_alice',           # was ElevenLabs Alice
    'stranger_strip': 'af_bella',   # Meera
    'stranger_brace': 'am_adam',    # Ravi
    'stranger_rail': 'bm_daniel',   # Joseph
    'stranger_rib': 'af_river',     # Ana
    'stranger_office': 'af_nicole', # Mira, an office worker in her 30s
    'stranger_cleaner': 'bf_emma',  # Ruth, an older night cleaner
    'driver': 'am_eric',            # the delivery driver, tired
    'narrator': 'af_heart',         # the premonitions' narrator: a soft, warm woman's voice, read slowly
}
RELEASE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
MODEL_FILES = {
    'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
    'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
}
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


SPEEDS = {'narrator': 0.8}   # a speaker's own speed, when it is not SPEED

def voice_key(text):  # the same file name as voiceKey() in src/story/voice-key.js
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')[:60]


def fingerprint(speaker, text):  # changes when the text, the voice or the speed changes
    return hashlib.sha1(f'{speaker}|{VOICE[speaker]}|{SPEEDS.get(speaker, SPEED)}|{text}'.encode('utf-8')).hexdigest()


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def model_dir():
    return os.environ.get('KOKORO_DIR', '/mnt/project-files/kokoro')


def fetch(d):
    os.makedirs(d, exist_ok=True)
    for name, want in MODEL_FILES.items():
        dest = os.path.join(d, name)
        if os.path.exists(dest) and sha256(dest) == want:
            continue
        print(f'downloading {name} from the kokoro-onnx release ...', flush=True)
        part = dest + '.part'
        urllib.request.urlretrieve(RELEASE + name, part)
        if sha256(part) != want:
            os.remove(part)
            sys.exit(f'{name}: checksum does not match, nothing was kept')
        os.replace(part, dest)


def read_plan(root):
    """Return {clip path: (speaker, text)} for every line. Exits on a speaker that has no voice."""
    with open(os.path.join(root, 'src/story/voice-lines.json'), encoding='utf-8') as f:
        lines = json.load(f)
    clips = {}
    for line in lines:
        speaker, text = line['speaker'], line['text']
        if speaker not in VOICE:
            sys.exit(f'no voice for speaker {speaker!r}: add it to VOICE in tools/tts-offline.py')
        rel = f'{speaker}/{voice_key(text)}.mp3'
        if rel in clips:
            if clips[rel][1] != text:
                print(f'warning: {rel} is the file for two different lines; the first one is kept', file=sys.stderr)
            continue
        clips[rel] = (speaker, text)
    return clips


def make_clip(kokoro, speaker, text, out):
    import numpy as np
    import soundfile as sf
    voice = VOICE[speaker]
    lang = 'en-gb' if voice.startswith('b') else 'en-us'
    samples, rate = kokoro.create(text, voice=voice, speed=SPEEDS.get(speaker, SPEED), lang=lang)
    samples = np.asarray(samples, dtype=np.float32)
    seconds = len(samples) / rate
    peak = float(np.max(np.abs(samples))) if len(samples) else 0.0
    if seconds < 0.3 or peak < 0.02:
        raise SystemExit(f'silent or too short: {speaker} {text!r} ({seconds:.2f}s, peak {peak:.3f})')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'clip.wav')
        sf.write(wav, samples, rate, subtype='PCM_16')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '44100',
                        '-codec:a', 'libmp3lame', '-b:a', '128k', out], check=True)
    return voice, seconds


def main():
    ap = argparse.ArgumentParser(description='Make the Kokoro voice clips for src/story/voice-lines.json.')
    ap.add_argument('--root', default=ROOT, help='a checkout with src/story/voice-lines.json and public/voices')
    ap.add_argument('--dry-run', action='store_true', help='list what would be made, and change nothing')
    ap.add_argument('--fetch', action='store_true', help='download the model files if they are missing')
    args = ap.parse_args()
    root = args.root

    clips = read_plan(root)
    voices_dir = os.path.join(root, 'public/voices')
    manifest_path = os.path.join(root, 'tools/voice-manifest.json')
    manifest = {}
    if os.path.exists(manifest_path):
        with open(manifest_path, encoding='utf-8') as f:
            manifest = json.load(f)

    make, adopt = [], []
    for rel, (speaker, text) in clips.items():
        fp = fingerprint(speaker, text)
        if not os.path.exists(os.path.join(voices_dir, rel)):
            make.append((rel, speaker, text, fp, 'new'))
        elif rel not in manifest:
            adopt.append((rel, fp))
        elif manifest[rel] != fp:
            make.append((rel, speaker, text, fp, 'changed'))

    unused = []
    if os.path.isdir(voices_dir):
        for speaker in sorted(os.listdir(voices_dir)):
            d = os.path.join(voices_dir, speaker)
            if os.path.isdir(d):
                unused += [f'{speaker}/{f}' for f in sorted(os.listdir(d))
                           if f.endswith('.mp3') and f'{speaker}/{f}' not in clips]

    new = sum(1 for m in make if m[4] == 'new')
    print(f'{len(clips)} clips for the lines. To make: {len(make)} ({new} new, {len(make) - new} changed). '
          f'Kept and recorded: {len(adopt)}. Clips no line uses: {len(unused)}.')
    for rel, *_, why in make:
        print(f'  make ({why}): {rel}')
    for rel in unused[:20]:
        print(f'  unused clip, not deleted: {rel}')
    if len(unused) > 20:
        print(f'  ... and {len(unused) - 20} more')
    if args.dry_run:
        return

    manifest = {rel: fp for rel, fp in manifest.items() if rel in clips}
    for rel, fp in adopt:
        manifest[rel] = fp

    def save():
        os.makedirs(os.path.dirname(manifest_path), exist_ok=True)
        with open(manifest_path, 'w', encoding='utf-8') as f:
            json.dump(manifest, f, indent=1, sort_keys=True)
            f.write('\n')

    save()
    if make:
        if args.fetch:
            fetch(model_dir())
        d = model_dir()
        missing = [os.path.join(d, n) for n in MODEL_FILES if not os.path.exists(os.path.join(d, n))]
        if missing:
            sys.exit('missing model files: ' + ', '.join(missing) + '\nRun again with --fetch, or set KOKORO_DIR.')
        from kokoro_onnx import Kokoro
        kokoro = Kokoro(os.path.join(d, 'kokoro-v1.0.onnx'), os.path.join(d, 'voices-v1.0.bin'))
        available = set(kokoro.get_voices())
        for rel, speaker, text, fp, _why in make:
            if VOICE[speaker] not in available:
                sys.exit(f'Kokoro has no voice named {VOICE[speaker]!r}')
            voice, seconds = make_clip(kokoro, speaker, text, os.path.join(voices_dir, rel))
            manifest[rel] = fp
            save()
            print(f'{speaker}\t{voice}\t{seconds:.2f}s\t{rel}', flush=True)
    print('done.')


if __name__ == '__main__':
    main()
