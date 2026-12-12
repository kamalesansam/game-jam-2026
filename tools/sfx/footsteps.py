"""Builds the footstep files (public/sfx/step_<surface><n>.mp3), one small set of single steps for each kind of floor
in the game. Every one is a recording of a real shoe on a real floor, listed in CREDITS.md; nothing is synthesised.
The recordings are kept out of the repository in assets-src/sfx/footsteps:

  oculus/    step_walk1-5, step_run1-5 .ogg   Tanu's set (Oculus Audio Pack 1, CC BY 4.0): a shoe on wood
  cdogs/     boots, tile, metal /<n>.ogg   "Footsteps on different surfaces" (opengameart.org, CC BY 3.0), cut from
             freesound.org recordings by swuing (concrete, 38873), ceberation (squeaky floor, 235524), Eelke (boots on aluminium, 462598)
  fantozzi/  Fantozzi-Stone{L,R}{1,2,3}.flac   Fantozzi's footsteps on stone (freesound pack 10338, CC0)

  python3 -I tools/sfx/footsteps.py      (needs ffmpeg)

rubber (the gym's rubber tiles) has no recording of its own: it is the concrete steps with the top rolled off, the
way a rubber mat takes the click out of a heel. Each file is levelled to the same peak, so the game sets the mix.
"""
import os, subprocess
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SRC, OUT = (os.path.join(ROOT, p) for p in ('assets-src/sfx/footsteps', 'public/sfx'))

def make(name, src, af='', peak=-3.0):
    tmp = f'/tmp/{name}.wav'
    chain = ','.join(x for x in ['aresample=44100', af] if x)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{SRC}/{src}', '-af', chain, '-ac', '1', tmp], check=True)
    info = subprocess.run(['ffmpeg', '-hide_banner', '-i', tmp, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    mx = float(info.split('max_volume:')[1].split('dB')[0])
    d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', tmp], capture_output=True, text=True).stdout)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-af', f'volume={peak - mx:.2f}dB,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02',
                    '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/{name}.mp3'], check=True)
    print(name, f'{d:.2f}s')

for i in range(1, 6):
    make(f'step_wood{i}', f'oculus/step_walk{i}.ogg')
    make(f'step_woodrun{i}', f'oculus/step_run{i}.ogg')
for i in range(5):
    make(f'step_concrete{i + 1}', f'cdogs/boots/{i}.ogg')
    make(f'step_tile{i + 1}', f'cdogs/tile/{i}.ogg')
    make(f'step_metal{i + 1}', f'cdogs/metal/{(0, 1, 2, 5, 6)[i]}.ogg')   # the five longest: the deck rings on
    make(f'step_rubber{i + 1}', f'cdogs/boots/{i + 4}.ogg', 'lowpass=f=700,lowpass=f=700')
for i, s in enumerate(('L1', 'R1', 'L2', 'R2', 'L3', 'R3')):
    make(f'step_stone{i + 1}', f'fantozzi/Fantozzi-Stone{s}.flac')
