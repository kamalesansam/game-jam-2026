"""Writes the game's three music cues as MIDI, then renders them with FluidSynth and the FluidR3 GM SoundFont (MIT).

Original music written for By a Thread. Each cue is played twice in one render and the second pass is kept, so the
reverb tail of the end runs into the start and the file loops without a seam.

  python3 tools/music/compose.py   (needs mido, fluidsynth, ffmpeg and /usr/share/sounds/sf2/FluidR3_GM.sf2)
"""
import os, random, re, subprocess, sys
import mido

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'music')
TMP = '/tmp/bat-music'
SF = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
TPB = 480

N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
def p(name):  # 'A3' -> midi number
    return N[name[:-1]] + 12 * (int(name[-1]) + 1)

class Song:
    def __init__(self, bpm, bars, seed):
        self.bpm, self.bars, self.rng = bpm, bars, random.Random(seed)
        self.tracks = {}  # ch -> list of (tick, msg)
        self.programs = {}
    def inst(self, ch, program, vol=100, pan=64, rev=80):
        self.programs[ch] = (program, vol, pan, rev)
        self.tracks.setdefault(ch, [])
    def note(self, ch, beat, dur, pitch, vel, human=0.0):
        r = self.rng
        t = beat + (r.uniform(-human, human) if human else 0)
        v = max(1, min(127, int(vel + (r.uniform(-6, 6) if human else 0))))
        on, off = int(max(0, t) * TPB), int(max(0, t + dur) * TPB)
        self.tracks[ch].append((on, mido.Message('note_on', channel=ch, note=pitch, velocity=v)))
        self.tracks[ch].append((off, mido.Message('note_off', channel=ch, note=pitch, velocity=0)))
    def cc(self, ch, beat, ctrl, val):
        self.tracks[ch].append((int(beat * TPB), mido.Message('control_change', channel=ch, control=ctrl, value=int(val))))
    def swell(self, ch, b0, b1, v0, v1, steps=16):  # expression (CC11) ramp
        for i in range(steps + 1):
            self.cc(ch, b0 + (b1 - b0) * i / steps, 11, v0 + (v1 - v0) * i / steps)
    def save(self, path, passes=2):
        mid = mido.MidiFile(ticks_per_beat=TPB)
        meta = mido.MidiTrack(); mid.tracks.append(meta)
        meta.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(self.bpm)))
        span = self.bars * 4 * TPB
        for ch, evs in self.tracks.items():
            tr = mido.MidiTrack(); mid.tracks.append(tr)
            prog, vol, pan, rev = self.programs[ch]
            head = [(0, mido.Message('program_change', channel=ch, program=prog)),
                    (0, mido.Message('control_change', channel=ch, control=7, value=vol)),
                    (0, mido.Message('control_change', channel=ch, control=10, value=pan)),
                    (0, mido.Message('control_change', channel=ch, control=91, value=rev)),
                    (0, mido.Message('control_change', channel=ch, control=93, value=0))]
            allev = head + [(t + k * span, m) for k in range(passes) for t, m in evs]
            allev.sort(key=lambda e: (e[0], 0 if e[1].type == 'note_off' else 1))
            last = 0
            for t, m in allev:
                tr.append(m.copy(time=t - last)); last = t
        mid.save(path)
    @property
    def seconds(self):
        return self.bars * 4 * 60 / self.bpm

def chord_notes(root, kind):
    iv = {'maj7': [0, 4, 7, 11], 'm7': [0, 3, 7, 10], 'm9': [0, 3, 7, 10, 14], 'add9': [0, 4, 7, 14], 'sus2': [0, 2, 7],
          'maj': [0, 4, 7], 'min': [0, 3, 7], 'sus4': [0, 5, 7], 'madd9': [0, 3, 7, 14], 'maj9': [0, 4, 7, 11, 14]}[kind]
    return [root + i for i in iv]

# ---------------------------------------------------------------- menu: "Small Beginnings", D major, slow and warm
def menu():
    s = Song(bpm=62, bars=32, seed=11)
    s.inst(0, 0, vol=92, pan=58, rev=95)      # piano
    s.inst(1, 49, vol=70, pan=70, rev=110)    # slow strings
    s.inst(2, 42, vol=66, pan=50, rev=100)    # cello
    s.inst(3, 89, vol=42, pan=64, rev=120)    # warm pad, far back
    prog = [('D3', 'maj9'), ('B2', 'm7'), ('G2', 'maj7'), ('A2', 'sus4'),
            ('D3', 'add9'), ('F#2', 'm7'), ('G2', 'maj7'), ('A2', 'maj')]
    # a falling, unhurried tune over the second and fourth eight bars
    tune = [('F#5', 0, 1.5), ('E5', 1.5, .5), ('D5', 2, 2), ('C#5', 4, 1.5), ('B4', 5.5, .5), ('A4', 6, 2),
            ('B4', 8, 1.5), ('C#5', 9.5, .5), ('D5', 10, 1), ('E5', 11, 1), ('A4', 12, 4),
            ('F#5', 16, 1.5), ('A5', 17.5, .5), ('G5', 18, 2), ('F#5', 20, 1.5), ('E5', 21.5, .5), ('C#5', 22, 2),
            ('D5', 24, 1.5), ('E5', 25.5, .5), ('F#5', 26, 1), ('E5', 27, 1), ('D5', 28, 4)]
    for bar in range(32):
        root, kind = prog[(bar // 2) % 8] if False else prog[bar % 8]
        r = p(root); cn = chord_notes(r, kind); b = bar * 4
        sect = bar // 8
        # pad and strings hold the chord the whole bar
        for n in cn[:4]:
            s.note(3, b, 4.05, n + 12, 50)
        if sect >= 1:
            for n in [cn[0] + 12, cn[1] + 12, cn[2] + 12]:
                s.note(1, b, 4.0, n, 58 if sect != 3 else 50)
        s.note(2, b, 4.0, r - 12 if r - 12 >= p('C2') else r, 60 if sect else 48)
        # piano: broken chord, left hand low, right hand open voicing, eighths with breath
        lh = [r - 12, r - 5, r]
        rh = sorted({cn[1] + 12, cn[2] + 12, cn[-1] + 12 if cn[-1] - r < 12 else cn[-1]})
        pat = [(0, lh[0], 52), (0.5, lh[1], 38), (1, lh[2], 40), (1.5, rh[0], 42), (2, rh[1], 40), (3, rh[-1], 36), (3.5, rh[1], 30)]
        for off, n, v in pat:
            s.note(0, b + off, 3.6 - off if off < 2 else 2.0, n, v - (6 if sect == 0 else 0), human=0.02)
    for name, start, dur in tune:
        for half in (8, 24):
            s.note(0, half * 4 + start * 1.0, dur * 0.95, p(name), 56, human=0.015)
    for ch in (0, 1, 2, 3):
        s.cc(ch, 0, 11, 110)
    s.swell(1, 32, 40, 40, 112); s.swell(1, 120, 128, 112, 60)
    return s

# ---------------------------------------------------------------- skywalk: "Hairline", A minor, a quiet pulse under the wind
def skywalk():
    s = Song(bpm=70, bars=32, seed=23)
    s.inst(0, 46, vol=72, pan=44, rev=90)     # harp ostinato
    s.inst(1, 48, vol=72, pan=76, rev=110)    # strings
    s.inst(2, 43, vol=78, pan=60, rev=90)     # contrabass, low hold
    s.inst(3, 0, vol=70, pan=64, rev=120)     # sparse high piano
    s.inst(4, 45, vol=60, pan=36, rev=90)     # pizzicato, second half
    prog = [('A2', 'madd9'), ('A2', 'madd9'), ('F2', 'maj7'), ('F2', 'maj7'),
            ('C3', 'add9'), ('C3', 'add9'), ('G2', 'sus2'), ('E2', 'sus4')]
    bell = {2: ['E6'], 6: ['C6', 'B5'], 10: ['A5'], 14: ['G5', 'E5'], 18: ['E6', 'D6'], 22: ['C6'], 26: ['B5', 'A5'], 30: ['E5']}
    for bar in range(32):
        root, kind = prog[bar % 8]; r = p(root); cn = chord_notes(r, kind); b = bar * 4; sect = bar // 8
        s.note(2, b, 4.0, r - 12 if r >= p('E2') else r, 50 + 6 * (sect in (1, 2)))
        for n in cn[:3]:
            s.note(1, b, 4.0, n + 12, 44 + 8 * (sect in (1, 2)))
        # harp: rising eighths, quiet, the clock of the level
        arp = [cn[0] + 12, cn[2] + 12, cn[1] + 24, cn[2] + 12] * 2
        for i, n in enumerate(arp):
            s.note(0, b + i * 0.5, 0.9, n, (44 if i % 4 == 0 else 32) + 4 * (sect in (1, 2)), human=0.01)
        if sect in (1, 2):
            for off in (0, 1.5, 2, 3):
                s.note(4, b + off, 0.4, cn[0] if off != 1.5 else cn[2], 44, human=0.01)
        for j, n in enumerate(bell.get(bar, [])):
            s.note(3, b + j * 2 + 1, 2.5, p(n), 40, human=0.02)
    for ch in range(5):
        s.cc(ch, 0, 11, 108)
    s.swell(1, 24, 32, 60, 115); s.swell(1, 88, 128, 115, 70)
    return s

# ---------------------------------------------------------------- kitchen: "After Close", E minor, warm and patient
def kitchen():
    s = Song(bpm=74, bars=32, seed=37)
    s.inst(0, 0, vol=88, pan=60, rev=85)      # piano
    s.inst(1, 32, vol=78, pan=58, rev=60)     # acoustic bass
    s.inst(2, 49, vol=60, pan=74, rev=110)    # strings
    s.inst(3, 11, vol=50, pan=40, rev=100)    # vibraphone, second half
    prog = [('E2', 'm9'), ('C2', 'maj7'), ('G2', 'maj7'), ('D2', 'add9'),
            ('E2', 'm9'), ('C2', 'maj7'), ('A2', 'm7'), ('B2', 'sus4')]
    for bar in range(32):
        root, kind = prog[bar % 8]; r = p(root); cn = chord_notes(r, kind); b = bar * 4; sect = bar // 8
        # bass: root, fifth, soft walk to the next chord
        nxt = p(prog[(bar + 1) % 8][0])
        for off, n, v in [(0, r, 64), (2, r + 7, 50), (3.5, nxt + (1 if nxt < r else -1), 40)]:
            s.note(1, b + off, 1.3 if off < 3 else 0.45, n, v, human=0.015)
        # piano: soft off-beat chords in the middle register
        voic = sorted([cn[1] + 12, cn[2] + 12, cn[3] + 12 if len(cn) > 3 else cn[0] + 24])
        for off, v in [(0.5, 40), (1.5, 34), (2.5, 38), (3.25, 30)]:
            for n in voic:
                s.note(0, b + off, 0.55, n, v - (5 if sect == 0 else 0), human=0.012)
        if sect >= 1:
            for n in (cn[0] + 12, cn[2] + 12, cn[1] + 24):
                s.note(2, b, 4.0, n, 46 if sect != 2 else 54)
        if sect in (2, 3) and bar % 2 == 0:
            line = [cn[-1] + 24, cn[2] + 24, cn[1] + 24]
            for j, n in enumerate(line):
                s.note(3, b + j * 1.5, 1.4, n, 46, human=0.02)
    for ch in range(4):
        s.cc(ch, 0, 11, 108)
    s.swell(2, 32, 40, 40, 110)
    return s

CUES = {'menu': menu}   # the level cues below are not in the game: the levels play a low tension bed instead (tools/sfx/build.py)

def render(name, song):
    os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    mid, wav = f'{TMP}/{name}.mid', f'{TMP}/{name}.wav'
    song.save(mid)
    subprocess.run(['fluidsynth', '-ni', '-g', '0.6', '-r', '48000', '-R', '1', '-C', '0',
                    '-o', 'synth.reverb.room-size=0.82', '-o', 'synth.reverb.damp=0.35', '-o', 'synth.reverb.width=0.9',
                    '-o', 'synth.reverb.level=0.7', '-F', wav, SF, mid], check=True, capture_output=True)
    L = song.seconds
    cut = ['-ss', f'{L:.6f}', '-t', f'{L:.6f}']
    tone = 'lowpass=f=9000,highpass=f=35'
    # keep the second pass; one fixed gain (no riding) to a quiet -24 LUFS so it sits under voices and effects
    meas = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, *cut, '-af', tone + ',ebur128', '-f', 'null', '-'],
                          capture_output=True, text=True).stderr
    lufs = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', meas)[-1])
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, *cut, '-af', f'{tone},volume={-24 - lufs:.2f}dB',
                    '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/{name}.mp3'], check=True)
    return L

if __name__ == '__main__':
    lens = {}
    for name, fn in CUES.items():
        if len(sys.argv) > 1 and name not in sys.argv[1:]: continue
        lens[name] = round(render(name, fn()), 4)
        print(name, lens[name], 's')
    print(lens)
