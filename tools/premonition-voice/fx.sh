#!/bin/bash
# fx.sh in.wav out.mp3 room.wav: the premonition voice. A touch lower (pitch 0.94, formants kept), a faint
# voice below it (pitch 0.71, -16 dB, dark), a dark room around it (room.wav), loudness -18 LUFS: just under the
# characters (about -16.6), so it reads as a voice in your head and sits above the ducked music.
in="$1"; out="$2"; room="${3:-$(dirname "$0")/room.wav}"
ffmpeg -hide_banner -loglevel error -y -i "$in" -i "$room" -filter_complex "
[0:a]aresample=48000,apad=pad_dur=1.6,asplit=2[v1][v2];
[v1]rubberband=pitch=0.94:formant=preserved,highpass=f=110,equalizer=f=3200:t=q:w=1.2:g=-2,equalizer=f=250:t=q:w=1:g=2[main];
[v2]rubberband=pitch=0.707,lowpass=f=1800,volume=-16dB[under];
[main][under]amix=inputs=2:normalize=0,asplit=2[dry][toverb];
[1:a]aresample=48000[ir];
[toverb][ir]afir=dry=0:wet=1[wet];
[dry]pan=stereo|c0=c0|c1=c0[drys];
[drys][wet]amix=inputs=2:weights='1 0.55':normalize=0,
silenceremove=stop_periods=-1:stop_duration=1.0:stop_threshold=-60dB,
loudnorm=I=-18:TP=-2:LRA=9,aresample=44100" -ac 2 -b:a 128k "$out"
