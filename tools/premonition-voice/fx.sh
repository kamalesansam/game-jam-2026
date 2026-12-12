#!/bin/bash
# fx.sh dry.wav swell.wav out.mp3 [room.wav] [wet]: finishes one of Death's whispered lines (see make.py).
#   dry    the three whispers, already placed left, middle and right: the rumble comes out (a whisper has no chest in
#          it), air goes in above 4 kHz
#   swell  the breath in before the words, kept dark so the words arrive brighter than what came before them
#   room   a dark echo behind everything
# Loudness is set to -16.5 LUFS, level with the characters: a whisper, but mixed like one in a film, so it is never lost
# under the drone that plays through a premonition.
set -e
dry="$1"; swell="$2"; out="$3"; room="${4:-$(dirname "$0")/room.wav}"; wet="${5:-0.5}"; tmp="$(mktemp -d)"
ffmpeg -hide_banner -loglevel error -y -i "$dry" -i "$swell" -i "$room" -filter_complex "
[0:a]aresample=48000,highpass=f=260,highpass=f=260,treble=g=4:f=4000,asplit=2[d][toroom];
[2:a]aresample=48000[ir];
[toroom][ir]afir=dry=0:wet=1[wet];
[1:a]aresample=48000,highpass=f=200,lowpass=f=3200,pan=stereo|c0=c0|c1=c0[sw];
[d][wet][sw]amix=inputs=3:weights='1 $wet 1':normalize=0" -ac 2 "$tmp/mix.wav"
i=$(ffmpeg -hide_banner -nostats -i "$tmp/mix.wav" -af ebur128 -f null - 2>&1 | awk '/I:/{v=$2} END{print v}')
gain=$(awk -v i="$i" 'BEGIN{printf "%.2f", -16.5 - i}')
ffmpeg -hide_banner -loglevel error -y -i "$tmp/mix.wav" -af "volume=${gain}dB,alimiter=limit=0.89:level=false,aresample=44100" -ac 2 -b:a 128k "$out"
rm -rf "$tmp"
