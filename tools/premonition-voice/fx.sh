#!/bin/bash
# fx.sh voice.wav whisper.wav swell.wav out.mp3 [room.wav]: Death's voice (see make.py).
#   voice    down about three semitones with the throat going down with it, so it is a bigger thing than a man;
#            a second copy an octave under it, dark and quiet
#   whisper  the same words as breath, over the top, a hair late
#   swell    the breath in before the words (made in make.py), dark, under the first word
#   room     a dark echo behind everything. Loudness -17 LUFS, level with the characters, over the turned-down music.
v="$1"; w="$2"; s="$3"; out="$4"; room="${5:-$(dirname "$0")/room.wav}"
ffmpeg -hide_banner -loglevel error -y -i "$v" -i "$w" -i "$room" -i "$s" -filter_complex "
[2:a]aresample=48000[ir2];
[0:a]aresample=48000,adelay=900:all=1,apad=pad_dur=1.8,asplit=2[a][b];
[a]rubberband=pitch=0.84,highpass=f=70,equalizer=f=180:t=q:w=1:g=3,equalizer=f=3000:t=q:w=1.5:g=-3[main];
[b]rubberband=pitch=0.42,lowpass=f=900,volume=-13dB[under];
[1:a]aresample=48000,adelay=930:all=1,apad=pad_dur=1.8,rubberband=pitch=0.92,highpass=f=1400,volume=-7dB[wh];
[main][under][wh]amix=inputs=3:normalize=0,asplit=2[dry][toroom];
[3:a]aresample=48000,apad=pad_dur=1.8,rubberband=pitch=0.84,lowpass=f=2500,volume=-8dB,pan=stereo|c0=c0|c1=c0[swell];
[toroom]pan=stereo|c0=c0|c1=c0[tr];
[tr][ir2]afir=dry=0:wet=1[wet];
[dry]pan=stereo|c0=c0|c1=c0[drys];
[drys][wet][swell]amix=inputs=3:weights='1 0.5 1':normalize=0,
silenceremove=start_periods=1:start_threshold=-50dB:stop_periods=-1:stop_duration=1.0:stop_threshold=-60dB,
loudnorm=I=-17:TP=-2:LRA=11,aresample=44100" -ac 2 -b:a 128k "$out"
